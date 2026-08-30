const express = require('express');
const mongoose = require('mongoose');
const { DailyAnalytics, BotAnalyticsSnapshot, Bot, Project } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { requireFeature } = require('../middleware/entitlements');
const botService = require('../services/botService');

const router = express.Router();
router.use(protect);
router.use(requireFeature('analytics'));

// ============================================================
// BOT-LEVEL ANALYTICS — all reads from pre-computed snapshots
// ============================================================

// GET /api/analytics/bots/:botId/overview
// Reads from BotAnalyticsSnapshot — single document read, zero aggregation
router.get('/bots/:botId/overview', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  const period = req.query.period || daysToperiod(req.query.days);

  const snap = await BotAnalyticsSnapshot.findOne({
    bot: req.params.botId,
    period,
  }).lean();

  if (!snap) {
    return res.json({
      tokens: { input: 0, output: 0, total: 0, cost: 0, requests: 0 },
      sessions: { total: 0, uniqueVisitors: 0, avgDuration: 0, avgMessages: 0 },
      feedback: { thumbsUp: 0, thumbsDown: 0 },
      leads: 0,
      avgLatencyMs: 0,
      refreshedAt: null,
    });
  }

  res.json({
    tokens: {
      input: snap.inputTokens,
      output: snap.outputTokens,
      total: snap.totalTokens,
      cost: Math.round(snap.estimatedCostUsd * 10000) / 10000,
      requests: snap.requests,
    },
    sessions: {
      total: snap.totalSessions,
      uniqueVisitors: snap.uniqueVisitors,
      avgDuration: snap.avgDurationSec,
      avgMessages: snap.avgMessages,
    },
    feedback: {
      thumbsUp: snap.thumbsUp,
      thumbsDown: snap.thumbsDown,
    },
    leads: snap.leadsCaptured,
    avgLatencyMs: snap.avgLatencyMs,
    refreshedAt: snap.refreshedAt,
  });
});

// GET /api/analytics/bots/:botId/usage-over-time
// Reads from DailyAnalytics — simple find with date range, no aggregation
router.get('/bots/:botId/usage-over-time', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  const botId = mongoose.Types.ObjectId.createFromHexString(req.params.botId);
  const { start, end } = getDateRange(req.query);

  const rows = await DailyAnalytics.find({
    bot: botId,
    date: { $gte: start, $lte: end },
  }).sort({ date: 1 }).lean();

  res.json(rows.map(d => ({
    date: d.date,
    tokens: d.totalTokens,
    inputTokens: d.inputTokens,
    outputTokens: d.outputTokens,
    cost: Math.round(d.estimatedCostUsd * 10000) / 10000,
    sessions: d.sessions,
    messages: d.messages,
    requests: d.requests,
    thumbsUp: d.thumbsUp,
    thumbsDown: d.thumbsDown,
    avgLatency: d.avgLatencyMs,
  })));
});

// GET /api/analytics/bots/:botId/sessions-breakdown
// Reads from BotAnalyticsSnapshot — single document read
router.get('/bots/:botId/sessions-breakdown', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  const period = req.query.period || daysToperiod(req.query.days);

  const snap = await BotAnalyticsSnapshot.findOne({
    bot: req.params.botId,
    period,
  }).lean();

  res.json({
    bySource: snap?.bySource || [],
    byDevice: snap?.byDevice || [],
    byCountry: snap?.byCountry || [],
    byPage: snap?.byPage || [],
  });
});

// GET /api/analytics/bots/:botId/feedback-stats
// Reads from BotAnalyticsSnapshot + DailyAnalytics for over-time chart
router.get('/bots/:botId/feedback-stats', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  const botId = mongoose.Types.ObjectId.createFromHexString(req.params.botId);
  const period = req.query.period || daysToperiod(req.query.days);
  const { start, end } = getDateRange(req.query);

  const [snap, dailyRows] = await Promise.all([
    BotAnalyticsSnapshot.findOne({ bot: req.params.botId, period }).lean(),
    DailyAnalytics.find({ bot: botId, date: { $gte: start, $lte: end } })
      .sort({ date: 1 }).select('date thumbsUp thumbsDown').lean(),
  ]);

  const total = {
    thumbsUp: snap?.thumbsUp || 0,
    thumbsDown: snap?.thumbsDown || 0,
    rate: 0,
  };
  const sum = total.thumbsUp + total.thumbsDown;
  if (sum > 0) total.rate = Math.round((total.thumbsUp / sum) * 100);

  res.json({
    total,
    overTime: dailyRows.map(d => ({
      date: d.date,
      thumbsUp: d.thumbsUp,
      thumbsDown: d.thumbsDown,
    })),
    recentNegative: snap?.recentNegative || [],
  });
});

// GET /api/analytics/bots/:botId/top-questions
// Reads from BotAnalyticsSnapshot — single document read
router.get('/bots/:botId/top-questions', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  const period = req.query.period || daysToperiod(req.query.days);

  const snap = await BotAnalyticsSnapshot.findOne({
    bot: req.params.botId,
    period,
  }).lean();

  res.json((snap?.topQuestions || []).map(q => ({
    question: q.question,
    count: q.count,
  })));
});

// ============================================================
// PROJECT-LEVEL ANALYTICS — reads from snapshots
// ============================================================

// GET /api/analytics/projects/:projectId/overview
router.get('/projects/:projectId/overview', async (req, res) => {
  const projectId = req.params.projectId;
  const period = req.query.period || daysToperiod(req.query.days);

  // Verify project ownership
  const project = await Project.findOne({ _id: projectId, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const bots = await Bot.find({ project: projectId, owner: req.user._id, deletedAt: null }).select('_id name').lean();
  const botIds = bots.map(b => b._id);

  // Read all bot snapshots for this project in one query
  const snaps = await BotAnalyticsSnapshot.find({
    bot: { $in: botIds },
    period,
  }).lean();

  const botMap = Object.fromEntries(bots.map(b => [b._id.toString(), b.name]));
  const snapMap = Object.fromEntries(snaps.map(s => [s.bot.toString(), s]));

  const perBot = botIds.map(id => {
    const s = snapMap[id.toString()] || {};
    return {
      botId: id,
      botName: botMap[id.toString()] || 'Unknown',
      tokens: s.totalTokens || 0,
      cost: Math.round((s.estimatedCostUsd || 0) * 10000) / 10000,
      requests: s.requests || 0,
      sessions: s.totalSessions || 0,
      avgLatency: s.avgLatencyMs || 0,
    };
  }).sort((a, b) => b.tokens - a.tokens);

  const totals = perBot.reduce((acc, b) => ({
    tokens: acc.tokens + b.tokens,
    cost: acc.cost + b.cost,
    requests: acc.requests + b.requests,
    sessions: acc.sessions + b.sessions,
  }), { tokens: 0, cost: 0, requests: 0, sessions: 0 });

  // Sum feedback across all bots
  const feedback = snaps.reduce((acc, s) => ({
    thumbsUp: acc.thumbsUp + (s.thumbsUp || 0),
    thumbsDown: acc.thumbsDown + (s.thumbsDown || 0),
  }), { thumbsUp: 0, thumbsDown: 0 });

  res.json({
    totals: {
      ...totals,
      cost: Math.round(totals.cost * 10000) / 10000,
      feedback,
    },
    perBot,
  });
});

// GET /api/analytics/projects/:projectId/usage-over-time
// Reads DailyAnalytics with a plain find() — groups by date in JS, no aggregation pipeline.
router.get('/projects/:projectId/usage-over-time', async (req, res) => {
  const project = await Project.findOne({ _id: req.params.projectId, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const bots = await Bot.find({ project: req.params.projectId, deletedAt: null }).select('_id').lean();
  const botIds = bots.map(b => b._id);
  const { start, end } = getDateRange(req.query);

  const rows = await DailyAnalytics.find({
    bot: { $in: botIds },
    date: { $gte: start, $lte: end },
  }).select('date totalTokens estimatedCostUsd requests sessions').lean();

  // Group by date in JS — no aggregation pipeline
  const byDate = {};
  for (const r of rows) {
    const key = r.date.toISOString().slice(0, 10);
    if (!byDate[key]) byDate[key] = { date: r.date, tokens: 0, cost: 0, requests: 0, sessions: 0 };
    byDate[key].tokens   += r.totalTokens || 0;
    byDate[key].cost     += r.estimatedCostUsd || 0;
    byDate[key].requests += r.requests || 0;
    byDate[key].sessions += r.sessions || 0;
  }

  res.json(Object.values(byDate).sort((a, b) => a.date - b.date).map(r => ({
    date: r.date,
    tokens: r.tokens,
    cost: Math.round(r.cost * 10000) / 10000,
    requests: r.requests,
    sessions: r.sessions,
  })));
});

// ============================================================
// HELPERS
// ============================================================

function daysToperiod(days) {
  const d = Number(days) || 30;
  if (d <= 7) return '7d';
  if (d <= 14) return '14d';
  if (d <= 30) return '30d';
  return '90d';
}

function getDateRange(query) {
  const { from, to, days } = query;
  const end = to ? new Date(to) : new Date();
  end.setHours(23, 59, 59, 999);
  let start;
  if (from) {
    start = new Date(from);
  } else {
    start = new Date();
    start.setDate(start.getDate() - (Number(days) || 30));
  }
  start.setHours(0, 0, 0, 0);
  return { start, end };
}

module.exports = router;
