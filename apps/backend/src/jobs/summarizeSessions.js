const { Session, Message } = require('@augnovo/db');
const { aiPost } = require('../services/aiServiceClient');
const { inactiveOwnerBotIds } = require('../services/ownerStatus');

const IDLE_MINUTES = 15;      // consider a session "ended" once idle this long
const MAX_MESSAGES = 40;      // don't send massive histories to /summarize
const MAX_PER_RUN = 20;       // per cron tick

const formatConversation = (messages) =>
  messages
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${(m.content || '').slice(0, 800)}`)
    .join('\n');

/**
 * Find sessions that look "done" (idle 15+ min, at least a couple messages,
 * no summary yet) and populate Session.summary via AI /summarize.
 */
const summarizeIdleSessions = async () => {
  const cutoff = new Date(Date.now() - IDLE_MINUTES * 60 * 1000);
  const skipBots = await inactiveOwnerBotIds().catch(() => []);
  const candidates = await Session.find({
    ...(skipBots.length ? { bot: { $nin: skipBots } } : {}),
    summary: { $in: ['', null] },
    messageCount: { $gte: 2 },
    endedAt: { $lte: cutoff },
  })
    .sort({ endedAt: 1 })
    .limit(MAX_PER_RUN)
    .lean();

  if (!candidates.length) return { processed: 0 };

  let processed = 0;
  for (const s of candidates) {
    try {
      const msgs = await Message.find({ bot: s.bot, sessionId: s.sessionId })
        .sort({ createdAt: 1 })
        .limit(MAX_MESSAGES)
        .lean();
      if (msgs.length < 2) continue;

      const conversation = formatConversation(msgs);
      const { data } = await aiPost(
        '/summarize',
        { conversation },
        { timeout: 20000 },
      );
      const summary = (data?.summary || '').trim();
      if (summary) {
        await Session.updateOne({ _id: s._id }, { $set: { summary } });
        processed += 1;
      }
    } catch (e) {
      // Log and continue — one bad session shouldn't stall the whole batch
      console.error(`[summarize] session ${s._id} failed:`, e.message);
    }
  }

  return { processed, considered: candidates.length };
};

module.exports = { summarizeIdleSessions };
