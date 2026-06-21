const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const { Bot, Document, Message } = require('@augnovo/db');
const { AI_SERVICE_URL } = require('../config');

const streamWidgetChat = async (botId, { question, sessionId = uuidv4(), history = [], apiKey }, res) => {
  const bot = await Bot.findOne({ _id: botId, apiKey, isActive: true });
  if (!bot) {
    const err = new Error('Invalid bot or API key');
    err.status = 403;
    throw err;
  }

  const docs = await Document.find({ bot: bot._id, status: 'ready' });
  const docIds = docs.map(d => d.aiDocId).filter(Boolean);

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

const getWidgetConfig = async (botId, apiKey) => {
  const bot = await Bot.findOne({ _id: botId, apiKey, isActive: true }).select('theme name');
  if (!bot) {
    const err = new Error('Invalid bot or API key');
    err.status = 403;
    throw err;
  }
  return { theme: bot.theme, name: bot.name };
};

const getWidgetConfigBySlug = async (slug) => {
  const bot = await Bot.findOne({ slug, isActive: true }).select('theme name apiKey');
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  return { botId: bot._id, apiKey: bot.apiKey, theme: bot.theme, name: bot.name };
};

module.exports = { streamWidgetChat, getWidgetConfig, getWidgetConfigBySlug };
