const axios = require('axios');
const { Bot, Document, Message, Session, TokenUsage } = require('@augnovo/db');
const { AI_SERVICE_URL } = require('../config');
const { estimateCost } = require('../utils/tokenCost');
const { tokensToCredits } = require('../utils/credits');
const { chatModelForUser } = require('../utils/planModel');

const ensureBotOwnership = async (botId, userId) => {
  const bot = await Bot.findOne({ _id: botId, owner: userId });
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  return bot;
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
    console.error('Doc sync failed (non-fatal):', e.message);
  }
};

const streamChat = async (bot, { question, sessionId = 'preview', history = [] }, res) => {
  const docs = await Document.find({ bot: bot._id, status: 'ready' });
  const docIds = docs.map(d => d.aiDocId).filter(Boolean);

  // Ensure AI service has the indexed data loaded
  await syncDocsWithAI(bot._id, docs);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  let fullAnswer = '';
  let tokenData = null;
  const startTime = Date.now();
  try {
    const chat_model = await chatModelForUser(bot.owner);
    const aiRes = await axios.post(
      `${AI_SERVICE_URL}/chat`,
      {
        question, doc_ids: docIds, history,
        bot_id: bot._id.toString(), session_id: sessionId,
        bot_type: bot.type,
        bot_name: bot.theme?.botName || bot.name,
        custom_instructions: bot.customInstructions,
        chat_model,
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
      const latencyMs = Date.now() - startTime;
      res.write('data: [DONE]\n\n');
      res.end();
      if (question && fullAnswer) {
        try {
          await Message.create([
            { bot: bot._id, sessionId, role: 'user', content: question },
            { bot: bot._id, sessionId, role: 'assistant', content: fullAnswer, latencyMs },
          ]);
          const inputTokens = tokenData?.input || 0;
          const outputTokens = tokenData?.output || 0;
          if (inputTokens > 0 || outputTokens > 0) {
            const model = tokenData?.model || '';
            await TokenUsage.create({
              user: bot.owner, bot: bot._id, project: bot.project, sessionId,
              inputTokens, outputTokens, totalTokens: inputTokens + outputTokens,
              credits: tokensToCredits(inputTokens + outputTokens),
              model, source: sessionId === 'preview' ? 'preview' : 'api',
              estimatedCostUsd: estimateCost(inputTokens, outputTokens, model),
              latencyMs,
            });
          }
          await Session.findOneAndUpdate(
            { bot: bot._id, sessionId },
            {
              $setOnInsert: { source: sessionId === 'preview' ? 'preview' : 'api', tags: sessionId === 'preview' ? ['test'] : [] },
              $inc: { messageCount: 2 },
              $set: { endedAt: new Date() },
            },
            { upsert: true },
          );
        } catch (e) {
          console.error('Failed to save messages:', e.message);
        }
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

const getHistory = async (botId, userId, { sessionId, limit = 50 }) => {
  await ensureBotOwnership(botId, userId);
  const query = { bot: botId };
  if (sessionId) query.sessionId = sessionId;
  const cappedLimit = Math.min(Number(limit) || 50, 200);
  const messages = await Message.find(query).sort({ createdAt: -1 }).limit(cappedLimit);
  return messages.reverse();
};

module.exports = { streamChat, getHistory, ensureBotOwnership };
