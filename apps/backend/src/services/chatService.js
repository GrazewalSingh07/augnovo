const axios = require('axios');
const { Bot, Document, Message } = require('@augnovo/db');
const { AI_SERVICE_URL } = require('../config');

const ensureBotOwnership = async (botId, userId) => {
  const bot = await Bot.findOne({ _id: botId, owner: userId });
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  return bot;
};

const streamChat = async (bot, { question, sessionId = 'preview', history = [] }, res) => {
  const docs = await Document.find({ bot: bot._id, status: 'ready' });
  const docIds = docs.map(d => d.aiDocId).filter(Boolean);
  if (!docIds.length) {
    const err = new Error('No ready documents. Upload and wait for processing.');
    err.status = 400;
    throw err;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  let fullAnswer = '';
  try {
    const aiRes = await axios.post(
      `${AI_SERVICE_URL}/chat`,
      { question, doc_ids: docIds, history, bot_id: bot._id.toString() },
      { responseType: 'stream', timeout: 120000 },
    );
    aiRes.data.on('data', (chunk) => {
      const text = chunk.toString();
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
  const messages = await Message.find(query).sort({ createdAt: -1 }).limit(Number(limit));
  return messages.reverse();
};

module.exports = { streamChat, getHistory, ensureBotOwnership };
