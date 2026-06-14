const express = require('express');
const axios = require('axios');
const { Bot, Document, Message } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

router.post('/:botId/chat', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });

  const { question, sessionId = 'preview', history = [] } = req.body;
  if (!question) return res.status(400).json({ message: 'Question required' });

  const docs = await Document.find({ bot: bot._id, status: 'ready' });
  const docIds = docs.map(d => d.aiDocId).filter(Boolean);
  if (!docIds.length) return res.status(400).json({ message: 'No ready documents. Upload and wait for processing.' });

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

router.get('/:botId/chat/history', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  const { sessionId, limit = 50 } = req.query;
  const query = { bot: bot._id };
  if (sessionId) query.sessionId = sessionId;
  const messages = await Message.find(query).sort({ createdAt: -1 }).limit(Number(limit));
  res.json(messages.reverse());
});

module.exports = router;
