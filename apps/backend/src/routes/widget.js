const express = require('express');
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const { Bot, Document, Message } = require('@augnovo/db');

const router = express.Router();

router.post('/:botId/chat', async (req, res) => {
  const { question, sessionId = uuidv4(), history = [], apiKey } = req.body;
  if (!question) return res.status(400).json({ message: 'Question required' });

  const bot = await Bot.findOne({ _id: req.params.botId, apiKey, isActive: true });
  if (!bot) return res.status(403).json({ message: 'Invalid bot or API key' });

  const docs = await Document.find({ bot: bot._id, status: 'ready' });
  const docIds = docs.map(d => d.aiDocId).filter(Boolean);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  let fullAnswer = '';
  try {
    const aiRes = await axios.post(
      `${process.env.AI_SERVICE_URL || 'http://localhost:8000'}/chat`,
      { question, doc_ids: docIds, history, bot_id: bot._id.toString() },
      { responseType: 'stream', timeout: 120000 }
    );
    aiRes.data.on('data', chunk => {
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
    aiRes.data.on('error', () => { res.write(`data: ${JSON.stringify({ error: 'Stream error' })}\n\n`); res.end(); });
  } catch {
    res.write(`data: ${JSON.stringify({ error: 'AI service unavailable' })}\n\n`);
    res.end();
  }
});

router.get('/:botId/config', async (req, res) => {
  const { apiKey } = req.query;
  const bot = await Bot.findOne({ _id: req.params.botId, apiKey, isActive: true }).select('theme name');
  if (!bot) return res.status(403).json({ message: 'Invalid bot or API key' });
  res.json({ theme: bot.theme, name: bot.name });
});

module.exports = router;
