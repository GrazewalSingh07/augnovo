const express = require('express');
const mongoose = require('mongoose');
const { Session, Lead, DailyAnalytics, BotAnalyticsSnapshot, Bot, Project, Message } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const botService = require('../services/botService');

const router = express.Router();
router.use(protect);

// ============================================================
// CSV HELPER
// ============================================================

function toCSV(headers, rows) {
  const escape = (val) => {
    let str = String(val ?? '');
    // Neutralize spreadsheet formula injection — lead fields and summaries
    // are visitor-controlled, and "=cmd|..." executes when opened in Excel.
    if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
    return str.includes(',') || str.includes('"') || str.includes('\n') ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map(h => escape(row[h])).join(','));
  }
  return lines.join('\n');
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

function daysToperiod(days) {
  const d = Number(days) || 30;
  if (d <= 7) return '7d';
  if (d <= 14) return '14d';
  if (d <= 30) return '30d';
  return '90d';
}

// ============================================================
// CSV EXPORTS
// ============================================================

// GET /api/exports/bots/:botId/sessions.csv
router.get('/bots/:botId/sessions.csv', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);

  const filter = { bot: req.params.botId };
  const { from, to } = req.query;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }

  const sessions = await Session.find(filter).sort({ createdAt: -1 }).lean();

  const headers = [
    'sessionId', 'source', 'messageCount', 'createdAt', 'endedAt',
    'durationSeconds', 'visitorId', 'pageUrl', 'deviceType', 'browser',
    'country', 'tags', 'outcome',
  ];

  const rows = sessions.map(s => ({
    sessionId: s.sessionId,
    source: s.source,
    messageCount: s.messageCount || 0,
    createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : '',
    endedAt: s.endedAt ? new Date(s.endedAt).toISOString() : '',
    durationSeconds: s.durationSeconds || 0,
    visitorId: s.visitorId || '',
    pageUrl: s.pageUrl || '',
    deviceType: s.deviceType || '',
    browser: s.browser || '',
    country: s.country || '',
    tags: (s.tags || []).join('; '),
    outcome: s.outcome || '',
  }));

  const csv = toCSV(headers, rows);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="sessions-${req.params.botId}.csv"`);
  res.send(csv);
});

// GET /api/exports/bots/:botId/leads.csv
router.get('/bots/:botId/leads.csv', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);

  const leads = await Lead.find({ bot: req.params.botId }).sort({ createdAt: -1 }).lean();

  // Collect all unique field keys across leads for dynamic columns
  const fieldKeys = new Set();
  leads.forEach(l => {
    if (l.fields && typeof l.fields === 'object') {
      Object.keys(l.fields).forEach(k => fieldKeys.add(k));
    }
  });
  const sortedFieldKeys = [...fieldKeys].sort();

  // Get message counts for each lead session
  const sessionIds = leads.map(l => l.sessionId);
  const messageCounts = await Message.aggregate([
    { $match: { bot: mongoose.Types.ObjectId.createFromHexString(req.params.botId), sessionId: { $in: sessionIds } } },
    { $group: { _id: '$sessionId', count: { $sum: 1 } } },
  ]);
  const countMap = Object.fromEntries(messageCounts.map(m => [m._id, m.count]));

  const headers = ['sessionId', ...sortedFieldKeys, 'messageCount', 'createdAt'];

  const rows = leads.map(l => {
    const row = {
      sessionId: l.sessionId,
      messageCount: countMap[l.sessionId] || 0,
      createdAt: l.createdAt ? new Date(l.createdAt).toISOString() : '',
    };
    for (const key of sortedFieldKeys) {
      row[key] = l.fields?.[key] ?? '';
    }
    return row;
  });

  const csv = toCSV(headers, rows);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="leads-${req.params.botId}.csv"`);
  res.send(csv);
});

// GET /api/exports/bots/:botId/analytics.csv
router.get('/bots/:botId/analytics.csv', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);

  const botId = mongoose.Types.ObjectId.createFromHexString(req.params.botId);
  const { start, end } = getDateRange(req.query);

  const rows = await DailyAnalytics.find({
    bot: botId,
    date: { $gte: start, $lte: end },
  }).sort({ date: 1 }).lean();

  const headers = [
    'date', 'sessions', 'messages', 'totalTokens', 'inputTokens',
    'outputTokens', 'estimatedCostUsd', 'requests', 'thumbsUp',
    'thumbsDown', 'avgLatencyMs',
  ];

  const csvRows = rows.map(d => ({
    date: d.date ? new Date(d.date).toISOString().split('T')[0] : '',
    sessions: d.sessions || 0,
    messages: d.messages || 0,
    totalTokens: d.totalTokens || 0,
    inputTokens: d.inputTokens || 0,
    outputTokens: d.outputTokens || 0,
    estimatedCostUsd: Math.round((d.estimatedCostUsd || 0) * 10000) / 10000,
    requests: d.requests || 0,
    thumbsUp: d.thumbsUp || 0,
    thumbsDown: d.thumbsDown || 0,
    avgLatencyMs: d.avgLatencyMs || 0,
  }));

  const csv = toCSV(headers, csvRows);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="analytics-${req.params.botId}.csv"`);
  res.send(csv);
});

// GET /api/exports/projects/:projectId/analytics.csv
router.get('/projects/:projectId/analytics.csv', async (req, res) => {
  const project = await Project.findOne({ _id: req.params.projectId, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const projectId = mongoose.Types.ObjectId.createFromHexString(req.params.projectId);
  const { start, end } = getDateRange(req.query);

  const rows = await DailyAnalytics.aggregate([
    { $match: { project: projectId, date: { $gte: start, $lte: end } } },
    { $group: {
      _id: '$date',
      sessions: { $sum: '$sessions' },
      messages: { $sum: '$messages' },
      totalTokens: { $sum: '$totalTokens' },
      inputTokens: { $sum: '$inputTokens' },
      outputTokens: { $sum: '$outputTokens' },
      estimatedCostUsd: { $sum: '$estimatedCostUsd' },
      requests: { $sum: '$requests' },
      thumbsUp: { $sum: '$thumbsUp' },
      thumbsDown: { $sum: '$thumbsDown' },
      avgLatencyMs: { $avg: '$avgLatencyMs' },
    }},
    { $sort: { _id: 1 } },
  ]);

  const headers = [
    'date', 'sessions', 'messages', 'totalTokens', 'inputTokens',
    'outputTokens', 'estimatedCostUsd', 'requests', 'thumbsUp',
    'thumbsDown', 'avgLatencyMs',
  ];

  const csvRows = rows.map(r => ({
    date: r._id ? new Date(r._id).toISOString().split('T')[0] : '',
    sessions: r.sessions || 0,
    messages: r.messages || 0,
    totalTokens: r.totalTokens || 0,
    inputTokens: r.inputTokens || 0,
    outputTokens: r.outputTokens || 0,
    estimatedCostUsd: Math.round((r.estimatedCostUsd || 0) * 10000) / 10000,
    requests: r.requests || 0,
    thumbsUp: r.thumbsUp || 0,
    thumbsDown: r.thumbsDown || 0,
    avgLatencyMs: Math.round(r.avgLatencyMs || 0),
  }));

  const csv = toCSV(headers, csvRows);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="analytics-project-${req.params.projectId}.csv"`);
  res.send(csv);
});

// ============================================================
// JSON REPORT
// ============================================================

// GET /api/exports/bots/:botId/report.json
router.get('/bots/:botId/report.json', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);

  const period = req.query.period || daysToperiod(req.query.days);

  const snap = await BotAnalyticsSnapshot.findOne({
    bot: req.params.botId,
    period,
  }).lean();

  if (!snap) {
    return res.json({
      period,
      generatedAt: new Date().toISOString(),
      overview: {
        tokens: { input: 0, output: 0, total: 0, cost: 0, requests: 0 },
        sessions: { total: 0, uniqueVisitors: 0, avgDuration: 0, avgMessages: 0 },
        feedback: { thumbsUp: 0, thumbsDown: 0 },
        leads: 0,
        avgLatencyMs: 0,
      },
      topQuestions: [],
      feedbackStats: { thumbsUp: 0, thumbsDown: 0, csatRate: 0 },
      sessionBreakdowns: { bySource: [], byDevice: [], byCountry: [], byPage: [] },
      recentNegativeFeedback: [],
    });
  }

  const feedbackTotal = (snap.thumbsUp || 0) + (snap.thumbsDown || 0);
  const csatRate = feedbackTotal > 0 ? Math.round((snap.thumbsUp / feedbackTotal) * 100) : 0;

  res.json({
    period,
    generatedAt: new Date().toISOString(),
    refreshedAt: snap.refreshedAt,
    overview: {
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
    },
    topQuestions: (snap.topQuestions || []).map(q => ({
      question: q.question,
      count: q.count,
    })),
    feedbackStats: {
      thumbsUp: snap.thumbsUp || 0,
      thumbsDown: snap.thumbsDown || 0,
      csatRate,
    },
    sessionBreakdowns: {
      bySource: snap.bySource || [],
      byDevice: snap.byDevice || [],
      byCountry: snap.byCountry || [],
      byPage: snap.byPage || [],
    },
    recentNegativeFeedback: snap.recentNegative || [],
  });
});

module.exports = router;
