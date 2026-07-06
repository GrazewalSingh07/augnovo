/**
 * Analytics Aggregation Jobs
 *
 * Two jobs:
 * 1. refreshSnapshots() — runs every 10 min via cron. Updates BotAnalyticsSnapshot
 *    for each active bot across all periods (7d/14d/30d/90d). This is what the
 *    dashboard reads — zero aggregation at query time.
 *
 * 2. aggregateDay(date) — runs nightly at 2 AM. Rolls up the day's raw data into
 *    DailyAnalytics for historical time-series charts.
 */
const { TokenUsage, Session, Message, Lead, Bot, DailyAnalytics, BotAnalyticsSnapshot } = require('@augnovo/db');

const PERIODS = [
  { key: '7d',  days: 7 },
  { key: '14d', days: 14 },
  { key: '30d', days: 30 },
  { key: '90d', days: 90 },
];

// ============================================================
// SNAPSHOT REFRESH (every 10 min)
// ============================================================
async function refreshSnapshots() {
  const bots = await Bot.find({}).select('_id project owner').lean();
  if (!bots.length) return 0;

  const ops = [];

  for (const bot of bots) {
    const botId = bot._id;

    for (const { key, days } of PERIODS) {
      const start = new Date();
      start.setDate(start.getDate() - days);
      start.setHours(0, 0, 0, 0);
      const end = new Date();

      const dateMatch = { $gte: start, $lte: end };

      const [tokenStats, sessionStats, feedbackStats, leadCount,
             bySource, byDevice, byCountry, byPage, topQuestions, recentNeg] = await Promise.all([
        TokenUsage.aggregate([
          { $match: { bot: botId, createdAt: dateMatch } },
          { $group: {
            _id: null,
            inputTokens: { $sum: '$inputTokens' },
            outputTokens: { $sum: '$outputTokens' },
            totalTokens: { $sum: '$totalTokens' },
            estimatedCostUsd: { $sum: '$estimatedCostUsd' },
            requests: { $sum: 1 },
            avgLatencyMs: { $avg: '$latencyMs' },
          }},
        ]),
        Session.aggregate([
          { $match: { bot: botId, createdAt: dateMatch } },
          { $group: {
            _id: null,
            totalSessions: { $sum: 1 },
            avgDuration: { $avg: '$durationSeconds' },
            avgMessages: { $avg: '$messageCount' },
            uniqueVisitors: { $addToSet: '$visitorId' },
          }},
        ]),
        Message.aggregate([
          { $match: { bot: botId, role: 'assistant', feedback: { $ne: null }, createdAt: dateMatch } },
          { $group: { _id: '$feedback', count: { $sum: 1 } } },
        ]),
        Lead.countDocuments({ bot: botId, createdAt: dateMatch }),
        Session.aggregate([
          { $match: { bot: botId, createdAt: dateMatch } },
          { $group: { _id: '$source', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),
        Session.aggregate([
          { $match: { bot: botId, deviceType: { $ne: null }, createdAt: dateMatch } },
          { $group: { _id: '$deviceType', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),
        Session.aggregate([
          { $match: { bot: botId, country: { $ne: null }, createdAt: dateMatch } },
          { $group: { _id: '$country', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 15 },
        ]),
        Session.aggregate([
          { $match: { bot: botId, pageUrl: { $ne: null }, createdAt: dateMatch } },
          { $group: { _id: '$pageUrl', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 10 },
        ]),
        Message.aggregate([
          { $match: { bot: botId, role: 'user', createdAt: dateMatch } },
          { $project: { content: { $toLower: { $trim: { input: '$content' } } } } },
          { $group: { _id: '$content', count: { $sum: 1 } } },
          { $match: { count: { $gt: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 25 },
        ]),
        Message.find({
          bot: botId, role: 'assistant', feedback: 'thumbs_down',
          createdAt: dateMatch,
        }).sort({ createdAt: -1 }).limit(20).select('content sessionId createdAt').lean(),
      ]);

      const tokens = tokenStats[0] || {};
      const sessions = sessionStats[0] || {};
      const feedbackMap = Object.fromEntries(feedbackStats.map(f => [f._id, f.count]));

      // Skip bots with zero activity in this period
      if (!tokens.requests && !sessions.totalSessions) continue;

      ops.push({
        updateOne: {
          filter: { bot: botId, period: key },
          update: {
            $set: {
              project: bot.project || null,
              inputTokens: tokens.inputTokens || 0,
              outputTokens: tokens.outputTokens || 0,
              totalTokens: tokens.totalTokens || 0,
              estimatedCostUsd: tokens.estimatedCostUsd || 0,
              requests: tokens.requests || 0,
              totalSessions: sessions.totalSessions || 0,
              uniqueVisitors: (sessions.uniqueVisitors || []).filter(Boolean).length,
              avgDurationSec: Math.round(sessions.avgDuration || 0),
              avgMessages: Math.round((sessions.avgMessages || 0) * 10) / 10,
              thumbsUp: feedbackMap.thumbs_up || 0,
              thumbsDown: feedbackMap.thumbs_down || 0,
              leadsCaptured: leadCount,
              avgLatencyMs: Math.round(tokens.avgLatencyMs || 0),
              bySource: bySource.map(s => ({ source: s._id || 'unknown', count: s.count })),
              byDevice: byDevice.map(d => ({ device: d._id, count: d.count })),
              byCountry: byCountry.map(c => ({ country: c._id, count: c.count })),
              byPage: byPage.map(p => ({ page: p._id, count: p.count })),
              topQuestions: topQuestions.map(q => ({ question: q._id, count: q.count })),
              recentNegative: recentNeg.map(m => ({
                content: m.content?.slice(0, 200),
                sessionId: m.sessionId,
                date: m.createdAt,
              })),
              refreshedAt: new Date(),
            },
          },
          upsert: true,
        },
      });
    }
  }

  if (ops.length > 0) {
    await BotAnalyticsSnapshot.bulkWrite(ops, { ordered: false });
  }
  return ops.length;
}

// ============================================================
// DAILY ROLLUP (nightly at 2 AM)
// ============================================================
async function aggregateDay(date) {
  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(date);
  dayEnd.setHours(23, 59, 59, 999);
  const dateMatch = { $gte: dayStart, $lte: dayEnd };

  const bots = await Bot.find({}).select('_id project').lean();
  const ops = [];

  for (const bot of bots) {
    const botId = bot._id;

    const [tokenStats, sessionStats, feedbackStats, leadCount, countryStats] = await Promise.all([
      TokenUsage.aggregate([
        { $match: { bot: botId, createdAt: dateMatch } },
        { $group: {
          _id: null,
          inputTokens: { $sum: '$inputTokens' },
          outputTokens: { $sum: '$outputTokens' },
          totalTokens: { $sum: '$totalTokens' },
          estimatedCostUsd: { $sum: '$estimatedCostUsd' },
          requests: { $sum: 1 },
          avgLatencyMs: { $avg: '$latencyMs' },
        }},
      ]),
      Session.aggregate([
        { $match: { bot: botId, createdAt: dateMatch } },
        { $group: {
          _id: null,
          sessions: { $sum: 1 },
          avgDuration: { $avg: '$durationSeconds' },
          visitors: { $addToSet: '$visitorId' },
          bySource: { $push: '$source' },
          byDevice: { $push: '$deviceType' },
          totalMessages: { $sum: '$messageCount' },
        }},
      ]),
      Message.aggregate([
        { $match: { bot: botId, role: 'assistant', feedback: { $ne: null }, createdAt: dateMatch } },
        { $group: { _id: '$feedback', count: { $sum: 1 } } },
      ]),
      Lead.countDocuments({ bot: botId, createdAt: dateMatch }),
      Session.aggregate([
        { $match: { bot: botId, country: { $ne: null }, createdAt: dateMatch } },
        { $group: { _id: '$country', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),
    ]);

    const tokens = tokenStats[0] || {};
    const sessions = sessionStats[0] || {};
    const feedbackMap = Object.fromEntries(feedbackStats.map(f => [f._id, f.count]));

    if (!tokens.requests && !sessions.sessions) continue;

    const sourceCounts = { widget: 0, preview: 0, api: 0 };
    (sessions.bySource || []).forEach(s => { if (sourceCounts[s] !== undefined) sourceCounts[s]++; });
    const deviceCounts = { desktop: 0, mobile: 0, tablet: 0 };
    (sessions.byDevice || []).forEach(d => { if (d && deviceCounts[d] !== undefined) deviceCounts[d]++; });

    const allVisitors = (sessions.visitors || []).filter(Boolean);
    let returningCount = 0;
    if (allVisitors.length > 0) {
      returningCount = await Session.countDocuments({
        bot: botId, visitorId: { $in: allVisitors }, createdAt: { $lt: dayStart },
      }).then(c => Math.min(c, allVisitors.length));
    }

    const msgCounts = await Message.aggregate([
      { $match: { bot: botId, createdAt: dateMatch } },
      { $group: { _id: '$role', count: { $sum: 1 } } },
    ]);
    const msgMap = Object.fromEntries(msgCounts.map(m => [m._id, m.count]));
    const fallbackCount = await Message.countDocuments({
      bot: botId, role: 'assistant', isFallback: true, createdAt: dateMatch,
    });

    ops.push({
      updateOne: {
        filter: { bot: botId, date: dayStart },
        update: {
          $set: {
            project: bot.project || null,
            sessions: sessions.sessions || 0,
            newVisitors: allVisitors.length - returningCount,
            returningVisitors: returningCount,
            messages: (msgMap.user || 0) + (msgMap.assistant || 0),
            userMessages: msgMap.user || 0,
            botMessages: msgMap.assistant || 0,
            inputTokens: tokens.inputTokens || 0,
            outputTokens: tokens.outputTokens || 0,
            totalTokens: tokens.totalTokens || 0,
            estimatedCostUsd: tokens.estimatedCostUsd || 0,
            requests: tokens.requests || 0,
            avgLatencyMs: Math.round(tokens.avgLatencyMs || 0),
            avgSessionDuration: Math.round(sessions.avgDuration || 0),
            thumbsUp: feedbackMap.thumbs_up || 0,
            thumbsDown: feedbackMap.thumbs_down || 0,
            fallbackCount,
            leadsCaptured: leadCount,
            sessionsBySource: sourceCounts,
            sessionsByDevice: deviceCounts,
            topCountries: countryStats.map(c => ({ country: c._id, count: c.count })),
          },
        },
        upsert: true,
      },
    });
  }

  if (ops.length > 0) {
    await DailyAnalytics.bulkWrite(ops, { ordered: false });
  }
  return ops.length;
}

module.exports = { aggregateDay, refreshSnapshots };
