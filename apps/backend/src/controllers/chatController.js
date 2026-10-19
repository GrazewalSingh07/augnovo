const { wrapController, requireFields } = require('../utils/controllerWrapper');
const { streamChat, getHistory, ensureBotOwnership } = require('../services/chatService');

const chat = wrapController('chat', async (req, res) => {
  if (!requireFields(req.body, ['question'], res)) return;
  const bot = req.chatBot || await ensureBotOwnership(req.params.botId, req.user._id);
  await streamChat(bot, req.body, res, { creditChecks: req.creditChecks });
});

const history = wrapController('chat', async (req, res) => {
  const messages = await getHistory(req.params.botId, req.user._id, req.query);
  res.json(messages);
});

module.exports = { chat, history };
