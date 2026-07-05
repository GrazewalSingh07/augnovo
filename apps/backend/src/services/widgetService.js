const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const { Bot, Document, Message, Lead, Session, TokenUsage, Subscription, botKey } = require('@augnovo/db');
const { AI_SERVICE_URL } = require('../config');

// Check if user has exceeded their token limit
const checkTokenLimit = async (userId) => {
  const sub = await Subscription.findOne({ user: userId, status: 'active' }).populate('plan');
  if (!sub?.plan) return { allowed: true };

  const limit = sub.plan.limits?.tokensPerMonth;
  if (!limit || limit >= 999999999) return { allowed: true };

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const usage = await TokenUsage.aggregate([
    { $match: { user: userId, createdAt: { $gte: monthStart } } },
    { $group: { _id: null, total: { $sum: '$totalTokens' } } },
  ]);
  const used = usage[0]?.total || 0;

  return { allowed: used < limit, used, limit, remaining: Math.max(0, limit - used) };
};

const syncDocsWithAI = async (botId, docs) => {
  const docsWithData = docs.filter(d => d.aiDocId && d.indexedData);
  if (!docsWithData.length) return;
  try {
    await axios.post(`${AI_SERVICE_URL}/sync`, {
      bot_id: botId.toString(),
      documents: docsWithData.map(d => ({
        doc_id: d.aiDocId,
        indexed_data: d.indexedData,
      })),
    }, { timeout: 10000 });
  } catch (e) {
    console.error('Widget doc sync failed (non-fatal):', e.message);
  }
};

const streamWidgetChat = async (botId, { question, sessionId = uuidv4(), history = [], apiKey }, res) => {
  // Verify apiKey decrypts to this botId
  const decryptedId = botKey.decrypt(apiKey);
  if (!decryptedId || decryptedId !== botId) {
    const err = new Error('Invalid auth key');
    err.status = 401;
    throw err;
  }
  const bot = await Bot.findOne({ _id: botId, isActive: true });
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }

  // Check token limit
  const tokenCheck = await checkTokenLimit(bot.owner);
  if (!tokenCheck.allowed) {
    const err = new Error('Token limit exceeded for this billing period');
    err.status = 429;
    throw err;
  }

  const docs = await Document.find({ bot: bot._id, status: 'ready' });
  const docIds = docs.map(d => d.aiDocId).filter(Boolean);

  await syncDocsWithAI(bot._id, docs);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  let fullAnswer = '';
  let tokenData = null;
  try {
    const aiRes = await axios.post(
      `${AI_SERVICE_URL}/chat`,
      {
        question, doc_ids: docIds, history,
        bot_id: bot._id.toString(),
        bot_type: bot.type,
        custom_instructions: bot.customInstructions,
      },
      { responseType: 'stream', timeout: 120000 },
    );
    aiRes.data.on('data', (chunk) => {
      const text = chunk.toString();

      if (text.includes('[TOKENS]')) {
        const parts = text.split('[TOKENS]');
        if (parts[0]) { fullAnswer += parts[0]; res.write(`data: ${JSON.stringify({ content: parts[0] })}\n\n`); }
        try { tokenData = JSON.parse(parts[1]); } catch {}
        return;
      }

      fullAnswer += text;
      res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
    });
    aiRes.data.on('end', async () => {
      res.write('data: [DONE]\n\n');
      res.end();
      await Message.create([
        { bot: bot._id, sessionId, role: 'user', content: question },
        { bot: bot._id, sessionId, role: 'assistant', content: fullAnswer },
      ]);

      // Record exact token usage from AI service
      const inputTokens = tokenData?.input || 0;
      const outputTokens = tokenData?.output || 0;
      if (inputTokens > 0 || outputTokens > 0) {
        await TokenUsage.create({
          user: bot.owner,
          bot: bot._id,
          project: bot.project,
          sessionId,
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
          model: tokenData?.model || '',
          source: 'widget',
        });
      }

      await Session.findOneAndUpdate(
        { bot: bot._id, sessionId },
        { $setOnInsert: { source: 'widget', tags: [] } },
        { upsert: true },
      );
    });
    aiRes.data.on('error', () => {
      res.write(`data: ${JSON.stringify({ error: 'Stream error' })}\n\n`);
      res.end();
    });
  } catch {
    res.write(`data: ${JSON.stringify({ error: 'AI service unavailable' })}\n\n`);
    res.end();
  }
};

const saveLead = async (botId, { sessionId, fields, apiKey }) => {
  const decryptedId = botKey.decrypt(apiKey);
  if (!decryptedId || decryptedId !== botId) {
    const err = new Error('Invalid auth key');
    err.status = 401;
    throw err;
  }
  const bot = await Bot.findOne({ _id: botId, isActive: true });
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  const lead = await Lead.findOneAndUpdate(
    { bot: bot._id, sessionId },
    { fields },
    { upsert: true, new: true },
  );
  return lead;
};

const validateEmbed = async (apiKey, origin) => {
  if (!apiKey) {
    const err = new Error('Auth key is required');
    err.status = 400;
    throw err;
  }

  // Decrypt the key to get bot ID
  const botId = botKey.decrypt(apiKey);
  if (!botId) {
    const err = new Error('Invalid auth key');
    err.status = 401;
    throw err;
  }

  const bot = await Bot.findOne({ _id: botId, isActive: true })
    .select('theme name leadCapture supportEmail allowedDomains');
  if (!bot) {
    const err = new Error('Bot not found or inactive');
    err.status = 401;
    throw err;
  }

  // Require at least one authorized domain — reject if none configured
  if (!bot.allowedDomains?.length) {
    const err = new Error('Unauthorized');
    err.status = 401;
    throw err;
  }

  {
    let hostname = null;
    try { hostname = origin ? new URL(origin).hostname : null; } catch {}

    if (!hostname) {
      const err = new Error('Unauthorized');
      err.status = 401;
      throw err;
    }

    const allowed = bot.allowedDomains.some(d =>
      hostname === d.domain || hostname.endsWith('.' + d.domain)
    );
    if (!allowed) {
      const err = new Error('Unauthorized');
      err.status = 401;
      throw err;
    }
  }

  return {
    botId: bot._id,
    theme: bot.theme,
    name: bot.name,
    leadCapture: bot.leadCapture,
    supportEmail: bot.supportEmail,
  };
};

const getWidgetConfigBySlug = async (slug) => {
  const bot = await Bot.findOne({ slug, isActive: true }).select('theme name apiKey');
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  return { botId: bot._id, apiKey: bot.apiKey, theme: bot.theme, name: bot.name, leadCapture: bot.leadCapture, supportEmail: bot.supportEmail };
};

module.exports = { streamWidgetChat, saveLead, validateEmbed, getWidgetConfigBySlug };
