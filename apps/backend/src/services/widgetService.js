const { v4: uuidv4 } = require('uuid');
const { Bot, Document, Message, Lead, Session, TokenUsage, Subscription, botKey } = require('@augnovo/db');
const { aiPost } = require('./aiServiceClient');
const { chatModelForUser } = require('../utils/planModel');
const { makeStreamProcessor } = require('../utils/chatStreamParser');
const { sendEmail, escapeHtml } = require('../utils/email');
const { User } = require('@augnovo/db');
const { estimateCost } = require('../utils/tokenCost');
const { tokensToCredits } = require('../utils/credits');

// Check if user has exceeded their credit limit
const checkTokenLimit = async (userId) => {
  const sub = await Subscription.findOne({ user: userId, status: 'active' }).populate('plan');
  if (!sub?.plan) return { allowed: true };

  const limit = sub.plan.limits?.creditsPerMonth;
  if (!limit || limit >= 999999999) return { allowed: true };

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const usage = await TokenUsage.aggregate([
    { $match: { user: userId, createdAt: { $gte: monthStart } } },
    { $group: { _id: null, total: { $sum: '$credits' } } },
  ]);
  const used = usage[0]?.total || 0;

  return { allowed: used < limit, used, limit, remaining: Math.max(0, limit - used) };
};

const syncDocsWithAI = async (botId, docs) => {
  const docsWithData = docs.filter(d => d.aiDocId && d.indexedData);
  if (!docsWithData.length) return;
  try {
    await aiPost('/sync', {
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

const streamWidgetChat = async (botId, { question, sessionId = uuidv4(), history = [], apiKey, visitorId, pageUrl, referrerUrl, deviceType, browser }, res) => {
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

  // Derive country from request headers if available (set by CDN/proxy)
  const country = res.req?.headers?.['cf-ipcountry'] || res.req?.headers?.['x-vercel-ip-country'] || null;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  let fullAnswer = '';
  let tokenData = null;
  const startTime = Date.now();
  try {
    const chat_model = await chatModelForUser(bot.owner);
    const aiRes = await aiPost(
      '/chat',
      {
        question, doc_ids: docIds, history,
        bot_id: bot._id.toString(),
        bot_type: bot.type,
        bot_name: bot.theme?.botName || bot.name,
        custom_instructions: bot.customInstructions,
        chat_model,
      },
      { responseType: 'stream', timeout: 120000 },
    );
    const processChunk = makeStreamProcessor({
      onStatus: (status) => {
        res.write(`data: ${JSON.stringify({ status })}\n\n`);
      },
      onContent: (content) => {
        fullAnswer += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      },
      onTokens: (parsed) => { tokenData = parsed; },
    });
    aiRes.data.on('data', processChunk);
    aiRes.data.on('end', async () => {
      const latencyMs = Date.now() - startTime;
      res.write('data: [DONE]\n\n');
      res.end();
      await Message.create([
        { bot: bot._id, sessionId, role: 'user', content: question },
        { bot: bot._id, sessionId, role: 'assistant', content: fullAnswer, latencyMs },
      ]);

      // Record exact token usage from AI service
      const inputTokens = tokenData?.input || 0;
      const outputTokens = tokenData?.output || 0;
      if (inputTokens > 0 || outputTokens > 0) {
        const model = tokenData?.model || '';
        await TokenUsage.create({
          user: bot.owner,
          bot: bot._id,
          project: bot.project,
          sessionId,
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
          credits: tokensToCredits(inputTokens + outputTokens),
          model,
          source: 'widget',
          estimatedCostUsd: estimateCost(inputTokens, outputTokens, model),
          latencyMs,
        });
      }

      // Upsert session with visitor metadata
      const sessionUpdate = {
        $setOnInsert: { source: 'widget', tags: [] },
        $inc: { messageCount: 2 },
        $set: { endedAt: new Date() },
      };
      // Only set visitor metadata on first message (insert)
      if (visitorId) sessionUpdate.$setOnInsert.visitorId = visitorId;
      if (pageUrl) sessionUpdate.$setOnInsert.pageUrl = pageUrl;
      if (referrerUrl) sessionUpdate.$setOnInsert.referrerUrl = referrerUrl;
      if (deviceType) sessionUpdate.$setOnInsert.deviceType = deviceType;
      if (browser) sessionUpdate.$setOnInsert.browser = browser;
      if (country) sessionUpdate.$setOnInsert.country = country;

      const sessionResult = await Session.findOneAndUpdate(
        { bot: bot._id, sessionId },
        sessionUpdate,
        { upsert: true, new: false, includeResultMetadata: true },
      );
      const isNewSession = !sessionResult.value;

      if (isNewSession && bot.notifyOnNewConversation) {
        notifyNewConversation(bot, { question, pageUrl, sessionId }).catch(
          (e) => console.error('[chat-notify] failed:', e.message),
        );
      }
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
  const result = await Lead.findOneAndUpdate(
    { bot: bot._id, sessionId },
    { fields },
    { upsert: true, new: true, includeResultMetadata: true },
  );
  const lead = result.value;
  const wasCreated = !!result.lastErrorObject?.upserted;

  // Fire-and-forget email notification on genuinely new leads only —
  // re-submissions in the same session update the doc and don't re-notify.
  if (wasCreated) {
    notifyLead(bot, lead).catch((e) => console.error('[lead] notify failed:', e.message));
  }

  return lead;
};

const notifyNewConversation = async (bot, { question, pageUrl, sessionId }) => {
  let recipient = bot.supportEmail;
  if (!recipient) {
    const owner = await User.findById(bot.owner).select('email').lean();
    recipient = owner?.email;
  }
  if (!recipient) return;

  const domain = bot.allowedDomains?.[0]?.domain || 'your website';
  const pageNote = pageUrl
    ? `<p style="margin:0 0 4px 0; color:#666; font-size:13px;">Page: <a href="${escapeHtml(pageUrl)}" style="color:#7C3AED;">${escapeHtml(pageUrl)}</a></p>`
    : '';

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:32px 20px;color:#1a1a2e;">
      <h2 style="margin:0 0 4px 0;font-size:20px;">New conversation on ${escapeHtml(bot.name)}</h2>
      <p style="color:#666;font-size:13px;margin:0 0 20px 0;">Someone just started chatting with your bot on <strong>${escapeHtml(domain)}</strong>.</p>
      <div style="background:#f5f5f7;border-radius:12px;padding:16px 20px;margin-bottom:20px;">
        <p style="margin:0 0 8px 0;color:#666;font-size:12px;text-transform:uppercase;letter-spacing:.05em;">First message</p>
        <p style="margin:0;color:#1a1a2e;font-size:15px;">${escapeHtml(question)}</p>
      </div>
      ${pageNote}
      <p style="color:#999;font-size:12px;margin-top:16px;">Session: <code>${escapeHtml(sessionId)}</code><br/>View the full conversation in your Augnovo dashboard.</p>
    </div>
  `;

  await sendEmail({
    to: recipient,
    subject: `New chat on "${bot.name}"`,
    html,
  });
};

const notifyLead = async (bot, lead) => {
  let recipient = bot.supportEmail;
  if (!recipient) {
    const owner = await User.findById(bot.owner).select('email').lean();
    recipient = owner?.email;
  }
  if (!recipient) return; // nothing to notify

  const rows = Object.entries(lead.fields || {})
    .map(([k, v]) => `
      <tr>
        <td style="padding: 6px 12px 6px 0; color: #666; font-size: 13px; vertical-align: top;">${escapeHtml(k)}</td>
        <td style="padding: 6px 0; color: #1a1a2e; font-size: 14px;">${escapeHtml(v || '')}</td>
      </tr>`)
    .join('');

  // Prefer the visitor's own email in Reply-To so the bot owner can just hit reply.
  const visitorEmail =
    lead.fields?.email || lead.fields?.Email || lead.fields?.email_address || null;

  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 20px; color: #1a1a2e;">
      <h2 style="margin: 0 0 4px 0; font-size: 20px;">New lead from ${escapeHtml(bot.name)}</h2>
      <p style="color: #666; font-size: 13px; margin: 0 0 20px 0;">Someone chatting with your bot just left their details.</p>
      <div style="background: #f5f5f7; border-radius: 12px; padding: 16px 20px; margin-bottom: 20px;">
        <table style="width: 100%; border-collapse: collapse;">${rows}</table>
      </div>
      <p style="color: #999; font-size: 12px;">
        Session: <code>${escapeHtml(lead.sessionId || '')}</code><br/>
        View full conversation in your Augnovo dashboard.
      </p>
    </div>
  `;

  await sendEmail({
    to: recipient,
    subject: `New lead from "${bot.name}"`,
    html,
    replyTo: visitorEmail || undefined,
  });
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
  const bot = await Bot.findOne({ slug, isActive: true }).select('theme name apiKey leadCapture supportEmail');
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  return { botId: bot._id, apiKey: bot.apiKey, theme: bot.theme, name: bot.name, leadCapture: bot.leadCapture, supportEmail: bot.supportEmail };
};

const submitFeedback = async (botId, { messageId, sessionId, feedback, apiKey }) => {
  const decryptedId = botKey.decrypt(apiKey);
  if (!decryptedId || decryptedId !== botId) {
    const err = new Error('Invalid auth key');
    err.status = 401;
    throw err;
  }

  if (!['thumbs_up', 'thumbs_down'].includes(feedback)) {
    const err = new Error('Invalid feedback value');
    err.status = 400;
    throw err;
  }

  // Find the assistant message to update - either by ID or by session (last assistant message)
  let msg;
  if (messageId) {
    msg = await Message.findOneAndUpdate(
      { _id: messageId, bot: botId, role: 'assistant' },
      { feedback },
      { new: true },
    );
  } else if (sessionId) {
    msg = await Message.findOneAndUpdate(
      { bot: botId, sessionId, role: 'assistant' },
      { feedback },
      { new: true, sort: { createdAt: -1 } },
    );
  }

  if (!msg) {
    const err = new Error('Message not found');
    err.status = 404;
    throw err;
  }
  return { success: true, feedback };
};

module.exports = { streamWidgetChat, saveLead, validateEmbed, getWidgetConfigBySlug, submitFeedback };
