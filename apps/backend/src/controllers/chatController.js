const { wrapController, requireFields } = require('../utils/controllerWrapper');
const { streamChat, getHistory, ensureBotOwnership } = require('../services/chatService');

const chat = wrapController('chat', async (req, res) => {
  if (!requireFields(req.body, ['question'], res)) return;
  const bot = await ensureBotOwnership(req.params.botId, req.user._id);
  // req is passed so the stream can abort the AI call on client disconnect
  await streamChat(bot, req.body, res, req);
});

const history = wrapController('chat', async (req, res) => {
  const messages = await getHistory(req.params.botId, req.user._id, req.query);
  res.json(messages);
});

module.exports = { chat, history };
