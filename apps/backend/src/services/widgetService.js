const { v4: uuidv4 } = require('uuid');
const { resolveSourceLinks } = require('./sourceLinks');
const { getForUser } = require('./entitlementsService');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { Bot, Document, Message, Lead, Session, TokenUsage, Subscription, Project, botKey, ChatMagicLink, ChatSession } = require('@augnovo/db');
const { aiPost } = require('./aiServiceClient');
const { chatModelForUser } = require('../utils/planModel');
const { makeStreamProcessor } = require('../utils/chatStreamParser');
const { sendBrandedEmail, escapeHtml } = require('../utils/email');
const { User } = require('@augnovo/db');
const { estimateCost } = require('../utils/tokenCost');
const { tokensToCredits, creditsToTokens } = require('../utils/credits');
const { monthlyWindowStart } = require('../utils/billingPeriod');
const { maybeSendCreditAlerts } = require('./creditAlerts');
const { JWT_SECRET } = require('../config');
const { guardChatMessage } = require('../utils/guardRails');
const connectorService = require('./connectorService');
const { isOwnerServing, isOwnerPaused } = require('./ownerStatus');
const { enterpriseTerms } = require('../utils/enterpriseTerms');

// A deactivated owner's bots are offline, and so are a lapsed (unpaid /
// cancelled) subscriber's — nothing serves until they subscribe again.
const assertOwnerActive = async (bot) => {
  if (await isOwnerServing(bot?.owner)) return;
  const err = new Error('This chatbot is currently unavailable');
  err.status = 403;
  throw err;
};

const MAGIC_LINK_TTL_MINUTES = 15;

const lookupBotForChatAuth = async (slug) => {
  const bot = await Bot.findOne({ slug, isActive: true }).select('chatAuth name theme owner');
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  await assertOwnerActive(bot);
  if (!bot.chatAuth?.enabled) {
    const err = new Error('Chat auth is not enabled for this bot');
    err.status = 400;
    throw err;
  }
  return bot;
};

const requestMagicLink = async ({ email, slug }) => {
  const normalizedEmail = (email || '').trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    const err = new Error('Valid email is required');
    err.status = 400;
    throw err;
  }

  const bot = await lookupBotForChatAuth(slug);

  const emailDomain = normalizedEmail.split('@')[1];
  const allowed = (bot.chatAuth.allowedDomains || []).some(d => d === emailDomain);
  if (!allowed) {
    const err = new Error('Your email is not authorized to access this chat.');
    err.status = 403;
    throw err;
  }

  // Invalidate any existing unused links for this email+bot so only one is live at a time
  await ChatMagicLink.deleteMany({ email: normalizedEmail, botId: bot._id, used: false });

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = ChatMagicLink.hashToken(rawToken);
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MINUTES * 60 * 1000);

  await ChatMagicLink.create({ email: normalizedEmail, botId: bot._id, tokenHash, expiresAt });

  // Build the magic link URL.
  // Production: slug-based subdomain (https://mybot.chat.augnovo.com?magic=<token>)
  // Dev: CHAT_BASE_URL is set to http://localhost:3002, slug passed as ?slug= param
  const chatBaseUrl = process.env.CHAT_BASE_URL;
  const prodUrl = `https://${slug}.chat.augnovo.com`;
  const baseUrl = chatBaseUrl || prodUrl;
  const magicUrl = chatBaseUrl
    ? `${baseUrl}?slug=${encodeURIComponent(slug)}&magic=${rawToken}`
    : `${baseUrl}?magic=${rawToken}`;

  const botName = slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  await sendBrandedEmail({
    to: normalizedEmail,
    subject: `Your sign-in link for ${botName}`,
    preheader: `Your one-time sign-in link for ${botName}. Expires in ${MAGIC_LINK_TTL_MINUTES} minutes.`,
    heading: `Sign in to ${escapeHtml(botName)}`,
    intro: `Click the button below to access the chat. This link expires in ${MAGIC_LINK_TTL_MINUTES} minutes and can only be used once.`,
    cta: { label: 'Open chat', url: escapeHtml(magicUrl) },
    bodyHtml: `<p style="margin:0;color:#9895b3;font-size:11px;word-break:break-all;">Or copy this link: ${escapeHtml(magicUrl)}</p>`,
    footerNote: 'You received this email because a sign-in link was requested for this address. If you didn\'t request it, you can safely ignore this email.',
  });

  return { message: 'If this email is authorized, a login link has been sent.' };
};

function parseDeviceLabel(userAgent = '') {
  let os = 'Unknown device';
  if (/iPhone/.test(userAgent)) os = 'iPhone';
  else if (/iPad/.test(userAgent)) os = 'iPad';
  else if (/Android/.test(userAgent)) os = 'Android';
  else if (/Windows/.test(userAgent)) os = 'Windows';
  else if (/Macintosh/.test(userAgent)) os = 'Mac';
  else if (/Linux/.test(userAgent)) os = 'Linux';

  let browser = '';
  if (/Edg\//.test(userAgent)) browser = 'Edge';
  else if (/Chrome\//.test(userAgent)) browser = 'Chrome';
  else if (/Firefox\//.test(userAgent)) browser = 'Firefox';
  else if (/Safari\//.test(userAgent)) browser = 'Safari';

  return browser ? `${os} · ${browser}` : os;
}

const verifyMagicLink = async ({ token, forceLogin = false }, userAgent = '') => {
  if (!token) {
    const err = new Error('Token is required');
    err.status = 400;
    throw err;
  }

  const tokenHash = ChatMagicLink.hashToken(token);
  // Peek first so the device-conflict prompt doesn't burn the link…
  const link = await ChatMagicLink.findOne({ tokenHash, used: false, expiresAt: { $gt: new Date() } });

  if (!link) {
    const err = new Error('This link has expired or already been used. Please request a new one.');
    err.status = 401;
    throw err;
  }

  // Check for an existing active session on another device
  if (!forceLogin) {
    const existing = await ChatSession.findOne({ email: link.email, botId: link.botId, expiresAt: { $gt: new Date() } });
    if (existing) {
      return { conflict: true, deviceLabel: existing.deviceLabel };
    }
  }

  // …then consume ATOMICALLY. The old read-then-save let two simultaneous
  // redemptions of the same emailed link both mint a chat session.
  const consumed = await ChatMagicLink.findOneAndUpdate(
    { _id: link._id, used: false },
    { $set: { used: true } },
  );
  if (!consumed) {
    const err = new Error('This link has expired or already been used. Please request a new one.');
    err.status = 401;
    throw err;
  }

  const sessionDays = (await Bot.findById(link.botId).select('chatAuth').lean())?.chatAuth?.sessionDays ?? 7;
  const sessionMs = sessionDays * 24 * 60 * 60 * 1000;

  const rawChatToken = jwt.sign(
    { type: 'chat_access', botId: link.botId.toString(), email: link.email },
    JWT_SECRET,
    { expiresIn: `${sessionDays}d` },
  );

  const sessionHash = ChatSession.hashToken(rawChatToken);
  const expiresAt = new Date(Date.now() + sessionMs);
  const deviceLabel = parseDeviceLabel(userAgent);

  // Replace any existing session for this email+bot
  await ChatSession.deleteMany({ email: link.email, botId: link.botId });
  await ChatSession.create({ email: link.email, botId: link.botId, tokenHash: sessionHash, expiresAt, deviceLabel });

  return { token: rawChatToken, email: link.email };
};

const logoutChatSession = async (chatToken) => {
  if (!chatToken) return;
  try {
    const hash = ChatSession.hashToken(chatToken);
    await ChatSession.deleteOne({ tokenHash: hash });
  } catch {
    // best-effort — token may already be gone
  }
};

// ── Widget authentication ──────────────────────────────────────────────────
// The embed key is public (it ships in the customer's page HTML), so it is an
// identifier, not a secret. Security properties enforced here:
//  1. Exact match against the STORED key (constant-time) — regenerating the
//     key in the dashboard genuinely revokes all previously issued keys.
//  2. An Origin/Referer header must be present and belong to an allowed
//     domain, an Augnovo-served chat page, or localhost (when enabled).
//     Headers are forgeable outside browsers — this raises the bar; the
//     revocable key + per-bot rate cap are the billing protection.


const timingSafeEq = (a, b) => {
  const A = Buffer.from(String(a || ''));
  const B = Buffer.from(String(b || ''));
  return A.length === B.length && A.length > 0 && crypto.timingSafeEqual(A, B);
};

const verifyWidgetAuth = async (botId, apiKey, req) => {
  const bot = await Bot.findOne({ _id: botId, isActive: true });
  if (!bot || !timingSafeEq(apiKey, bot.apiKey)) {
    const err = new Error('Invalid auth key');
    err.status = 401;
    throw err;
  }
  await assertOwnerActive(bot);

  const src = req?.get?.('origin') || req?.get?.('referer') || '';
  let hostname = null;
  try { hostname = src ? new URL(src).hostname.toLowerCase() : null; } catch {}
  if (!hostname) {
    const err = new Error('Request origin required');
    err.status = 403;
    throw err;
  }
  const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname);
  // Our own surfaces only — narrower than the old *.augnovo.com wildcard,
  // but it must include the widget host itself: the embed iframe is served
  // from chat.augnovo.com (slugless bots) or <slug>.chat.augnovo.com, so
  // that IS the origin every embedded widget reports.
  const ownHost = hostname === 'app.augnovo.com'
    || hostname === 'chat.augnovo.com'
    || (bot.slug && hostname === `${bot.slug}.chat.augnovo.com`)
    || hostname.endsWith('.portal.augnovo.com');
  const allowed = ownHost
    || (isLocal && bot.allowLocalhost)
    || bot.allowedDomains?.some((d) => hostname === d.domain || hostname.endsWith('.' + d.domain));
  if (!allowed) {
    console.warn(`[widget] origin "${hostname}" rejected for bot ${bot._id} (allowed: ${(bot.allowedDomains || []).map((d) => d.domain).join(', ') || 'none'})`);
    const err = new Error('This domain is not authorized for this chatbot');
    err.status = 403;
    throw err;
  }

  return bot;
};

// Per-bot chat throughput cap — the per-IP limiter is trivially distributed,
// so this bounds total spend on a single bot regardless of source IPs.
const BOT_CHAT_LIMIT_PER_MIN = Number(process.env.WIDGET_BOT_CHAT_LIMIT || 120);
const _botChatWindows = new Map();
const checkBotChatLimit = (botId) => {
  const key = String(botId);
  const now = Date.now();
  let w = _botChatWindows.get(key);
  if (!w || now >= w.resetAt) {
    w = { count: 0, resetAt: now + 60_000 };
    _botChatWindows.set(key, w);
  }
  w.count += 1;
  if (_botChatWindows.size > 10_000) _botChatWindows.clear(); // bound memory
  if (w.count > BOT_CHAT_LIMIT_PER_MIN) {
    const err = new Error('This chatbot is receiving too many messages right now. Please try again in a minute.');
    err.status = 429;
    throw err;
  }
};

// Session ids are client-supplied; constrain to a safe shape so they can't
// smuggle query operators or unbounded strings into lookups.
const SESSION_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const safeSessionId = (sessionId) =>
  (typeof sessionId === 'string' && SESSION_ID_RE.test(sessionId)) ? sessionId : uuidv4();

const clip = (v, max) => (typeof v === 'string' ? v.slice(0, max) : null);

// Per-project allocation: when the owner has carved credits out for this
// project (Project.monthlyCreditLimit), its bots pause once the slice is
// used up — this is what lets an agency bill THEIR client per project.
const checkProjectCreditLimit = async (bot) => {
  if (!bot.project) return { allowed: true };
  // Independent reads go out together: the database is a 190 ms round trip
  // away from the server, so every sequential query is felt by the visitor.
  const [project, sub] = await Promise.all([
    Project.findById(bot.project).select('monthlyCreditLimit').lean(),
    Subscription.findOne({ user: bot.owner, status: { $in: ['active', 'trialing', 'past_due'] } }).lean(),
  ]);
  const limit = project?.monthlyCreditLimit || 0;
  if (!limit) return { allowed: true }; // no allocation set — account cap only
  const windowStart = monthlyWindowStart(sub);

  const usage = await TokenUsage.aggregate([
    { $match: { project: bot.project, createdAt: { $gte: windowStart } } },
    { $group: { _id: null, total: { $sum: '$credits' } } },
  ]);
  const used = usage[0]?.total || 0;
  return { allowed: used < limit, used, limit, remaining: Math.max(0, limit - used) };
};

// Hard per-request spend ceiling, in tokens, from whichever pool is tighter
// (account allowance incl. top-ups, or the project's allocation). The AI
// service counts the prompt against this BEFORE every model call, so a
// request that can't be paid for is refused rather than billed afterwards —
// usage can no longer overshoot the cap by "one last answer". null = no cap
// (enterprise metered, or no limits configured).
const tokenBudgetFrom = (tokenCheck, projectCheck) => {
  const pools = [tokenCheck?.remaining, projectCheck?.remaining].filter((v) => typeof v === 'number');
  if (!pools.length) return null;
  return creditsToTokens(Math.min(...pools));
};

const tokenBudgetFor = async (bot) => {
  const tokenCheck = await checkTokenLimit(bot.owner);
  const projectCheck = tokenCheck.allowed ? await checkProjectCreditLimit(bot) : { allowed: true };
  return { allowed: tokenCheck.allowed && projectCheck.allowed, tokenBudget: tokenBudgetFrom(tokenCheck, projectCheck) };
};

// Check if user has exceeded their credit limit (includes bonus top-up credits)
const checkTokenLimit = async (userId) => {
  // past_due is included: it keeps full entitlements during Stripe's retry
  // grace period, so it must be capped by the same limit — not uncapped.
  let sub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] } }).populate('plan');
  if (!sub?.plan) {
    // A paid plan that ended pauses the account: nothing is spent until a
    // plan is bought again. Only a never-paid account resolves to Free.
    if (await isOwnerPaused(userId)) return { allowed: false, used: 0, limit: 0, remaining: 0, suspended: true };
    const { Plan } = require('@augnovo/db');
    const free = await Plan.findOne({ slug: 'free', isActive: true }).lean();
    if (!free) return { allowed: true };
    sub = { plan: free, bonusCredits: 0, currentPeriodStart: null };
  }

  // Enterprise is metered pay-per-use — usage beyond the included allowance
  // is billed, not blocked. EXCEPT: once the UNBILLED overage cost reaches
  // the plan's overageCapGBP (credit-risk bound on invoice-billed accounts),
  // bots pause until the invoice cycle clears it. Cap null/0 = uncapped.
  if (sub.plan.isEnterprise) {
    const cap = sub.plan.overageCapGBP;
    const { includedTokens, ratePer1M: rate } = enterpriseTerms(sub, sub.plan);
    if (!cap || !(rate > 0)) return { allowed: true };

    const windowStart = monthlyWindowStart(sub);
    const agg = await TokenUsage.aggregate([
      { $match: { user: userId, createdAt: { $gte: windowStart } } },
      { $group: { _id: null, tokens: { $sum: '$totalTokens' } } },
    ]);
    const usedTokens = agg[0]?.tokens || 0;
    const overageCost = Math.max(0, usedTokens - includedTokens) / 1_000_000 * rate;
    return { allowed: overageCost < cap, used: usedTokens, limit: null, overageCost, overageCapGBP: cap };
  }

  const planLimit = sub.plan.limits?.creditsPerMonth;
  if (!planLimit || planLimit >= 999999999) return { allowed: true, subId: sub._id || null };

  const totalLimit = planLimit + (sub.bonusCredits || 0);

  // Monthly usage window anchored to the billing period. For yearly plans
  // this steps month-by-month inside the year — otherwise a yearly customer
  // would get one month's credits for the entire year.
  const periodStart = monthlyWindowStart(sub);
  const usage = await TokenUsage.aggregate([
    { $match: { user: userId, createdAt: { $gte: periodStart } } },
    { $group: { _id: null, total: { $sum: '$credits' } } },
  ]);
  const used = usage[0]?.total || 0;
  // Credits already promised to chats still running count as spent.
  const reservedTokens = sub.reservedTokens || 0;
  const reservedCredits = tokensToCredits(reservedTokens);
  const remaining = Math.max(0, totalLimit - used - reservedCredits);

  return { allowed: used + reservedCredits < totalLimit, used, limit: totalLimit, planLimit, bonusCredits: sub.bonusCredits || 0, remaining, subId: sub._id || null, reservedTokens };
};

// The most one request may spend. Bounds what a single chat can burn and
// what it reserves — without it the first of two parallel requests would
// reserve the whole remaining allowance and starve the second.
const PER_REQUEST_MAX_TOKENS = 90_000; // 150 credits

// Reserve this request's token budget on the subscription row BEFORE the
// model is called. Compare-and-set on the reserved total we observed, so two
// requests racing for the last credits cannot both get them; the loser
// re-reads once and takes what is left. Returns { allowed, tokenBudget,
// tokenCheck, projectCheck, release }. release() must run exactly once after
// the usage row is written (or the call failed).
// `pre` = { tokenCheck, projectCheck } already computed by the caller a
// moment ago (the dashboard route checks before it answers 402); reused on
// the first attempt so the same seven queries are not run twice per chat.
const reserveTokenBudget = async (bot, pre = null) => {
  const noop = () => Promise.resolve();
  for (let attempt = 0; attempt < 2; attempt++) {
    const usePre = attempt === 0 && pre?.tokenCheck;
    const [tokenCheck, projectCheck] = usePre
      ? [pre.tokenCheck, pre.projectCheck || { allowed: true }]
      : await Promise.all([checkTokenLimit(bot.owner), checkProjectCreditLimit(bot)]);
    if (!tokenCheck.allowed || !projectCheck.allowed) return { allowed: false, tokenBudget: 0, tokenCheck, projectCheck, release: noop };
    const pool = tokenBudgetFrom(tokenCheck, projectCheck);
    const tokenBudget = pool === null ? PER_REQUEST_MAX_TOKENS : Math.min(pool, PER_REQUEST_MAX_TOKENS);
    if (pool !== null && tokenBudget <= 0) return { allowed: false, tokenBudget: 0, tokenCheck, projectCheck, release: noop };
    // Unlimited / enterprise / no row: nothing to reserve against.
    if (pool === null || !tokenCheck.subId) return { allowed: true, tokenBudget, tokenCheck, projectCheck, release: noop };
    const claimed = await Subscription.findOneAndUpdate(
      { _id: tokenCheck.subId, reservedTokens: tokenCheck.reservedTokens || 0 },
      { $inc: { reservedTokens: tokenBudget } },
    );
    if (claimed) {
      let released = false;
      const release = async () => {
        if (released) return; released = true;
        await Subscription.updateOne({ _id: tokenCheck.subId }, { $inc: { reservedTokens: -tokenBudget } }).catch(() => {});
        await Subscription.updateOne({ _id: tokenCheck.subId, reservedTokens: { $lt: 0 } }, { $set: { reservedTokens: 0 } }).catch(() => {});
      };
      return { allowed: true, tokenBudget, tokenCheck, projectCheck, release };
    }
    // Someone else reserved in between — loop re-reads with their claim counted.
  }
  return { allowed: false, tokenBudget: 0, tokenCheck: { allowed: false }, projectCheck: { allowed: true }, release: noop };
};

const syncDocsWithAI = async (botId, docs) => {
  // Two steps, because this runs before every single chat: first a probe
  // with ids only — the AI service names what it does not hold — and only
  // those documents are then read from Mongo and sent with their index.
  // Shipping every index on every message (a crawled site's is ~0.5 MB)
  // was costing seconds before the visitor saw anything.
  const ids = docs.map(d => d.aiDocId).filter(Boolean);
  if (!ids.length) return;
  try {
    const probe = await aiPost('/sync', { bot_id: botId.toString(), documents: ids.map((doc_id) => ({ doc_id })) }, { timeout: 10000 });
    const missing = Array.isArray(probe?.data?.missing) ? probe.data.missing : [];
    if (!missing.length) return;
    const full = await Document.find({ bot: botId, aiDocId: { $in: missing } }).select('aiDocId indexedData').lean();
    const withData = full.filter((d) => d.indexedData);
    if (!withData.length) return;
    await aiPost('/sync', {
      bot_id: botId.toString(),
      documents: withData.map((d) => ({ doc_id: d.aiDocId, indexed_data: d.indexedData })),
    }, { timeout: 30000 });
  } catch (e) {
    console.error('Widget doc sync failed (non-fatal):', e.message);
  }
};

const MAX_QUESTION_LEN = 4000;

const streamWidgetChat = async (botId, body, res, req) => {
  const { question, apiKey, chatToken, browser } = body || {};

  // Auth FIRST — the injection guard must not be an unauthenticated oracle
  const bot = await verifyWidgetAuth(botId, apiKey, req);

  if (typeof question !== 'string' || !question.trim()) {
    const err = new Error('question is required');
    err.status = 400;
    throw err;
  }
  if (question.length > MAX_QUESTION_LEN) {
    const err = new Error(`Message is too long (max ${MAX_QUESTION_LEN} characters)`);
    err.status = 400;
    throw err;
  }
  guardChatMessage(question);
  checkBotChatLimit(botId);

  // Client-supplied metadata is constrained to safe shapes/lengths
  const sessionId = safeSessionId(body?.sessionId);
  const visitorId = (typeof body?.visitorId === 'string' && /^[\w-]{1,64}$/.test(body.visitorId)) ? body.visitorId : null;
  const pageUrl = clip(body?.pageUrl, 500);
  const referrerUrl = clip(body?.referrerUrl, 500);
  const deviceType = ['desktop', 'mobile', 'tablet'].includes(body?.deviceType) ? body.deviceType : null;

  // Block chats when the bot owner's subscription has lapsed.
  // past_due gets a 24-hour grace window from the first failed payment; one
  // automatic retry runs at the end of it and a failure cancels the
  // subscription (jobs/addonLifecycle.js). After the window, or when
  // cancelled/expired, the bot answers with the unavailable message.
  const PAST_DUE_GRACE_HOURS = 24;
  // Everything the chat needs before the model is called, fetched at once.
  // Sequentially these were ~20 database round trips (≈4 s at 190 ms each)
  // before the visitor saw the typing indicator. The reservation is taken
  // here too and handed back below if a later check refuses the chat.
  const t0 = Date.now();
  const needsSession = !!(bot.chatAuth?.enabled && chatToken);
  const [ownerSub, ownerActive, reservation, ownerEnt, chat_model, connectors, activeSession] = await Promise.all([
    Subscription.findOne({ user: bot.owner }).sort({ createdAt: -1 }).select('status pastDueSince').lean(),
    isOwnerServing(bot.owner),
    reserveTokenBudget(bot),
    getForUser(bot.owner),
    chatModelForUser(bot.owner),
    connectorService.payloadForBot(bot._id, bot.owner),
    needsSession ? ChatSession.exists({ tokenHash: ChatSession.hashToken(chatToken) }) : Promise.resolve(null),
  ]);
  const tChecks = Date.now();
  const graceExpired = ownerSub?.status === 'past_due'
    && ownerSub.pastDueSince
    && (Date.now() - new Date(ownerSub.pastDueSince).getTime()) > PAST_DUE_GRACE_HOURS * 60 * 60 * 1000;
  if (!ownerActive || (ownerSub && (['cancelled', 'expired'].includes(ownerSub.status) || graceExpired))) {
    await reservation.release();
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    const msg = "I'm sorry, this chat service is currently unavailable. Please contact the website owner for assistance.";
    res.write(`data: ${JSON.stringify({ content: msg })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
    return;
  }

  // If chatAuth is enabled, require a valid chat access token
  let signedInEmail = null;
  if (bot.chatAuth?.enabled) {
    const deny = async (message) => {
      await reservation.release();
      const err = new Error(message);
      err.status = 401;
      throw err;
    };
    if (!chatToken) await deny('Authentication required');
    let payload;
    try {
      payload = jwt.verify(chatToken, JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      await deny('Invalid or expired session. Please log in again.');
    }
    if (payload.type !== 'chat_access' || payload.botId !== botId) await deny('Invalid session token');
    // The session must still be active in the DB (catches force-logged-out tokens)
    if (!activeSession) await deny('Session ended. Please log in again.');
    signedInEmail = typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
  }

  // Check token limit — stream a user-facing message instead of throwing
  // so the visitor sees a proper chat bubble rather than a silent failure.
  const { tokenCheck, projectCheck } = reservation;
  if (!reservation.allowed) {
    maybeSendCreditAlerts(bot); // make sure the 100% email went out even if usage jumped past it
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    const msg = "I'm sorry, our chat is temporarily unavailable. Please contact us directly for assistance.";
    res.write(`data: ${JSON.stringify({ content: msg })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
    return;
  }

  // Google Doc copies are only answerable while the Docs add-on is live —
  // the sheet tools behave the same way (see connectorService.payloadForBot).
  const docQuery = { bot: bot._id, status: 'ready', ...(ownerEnt.features?.docsConnector === true ? {} : { source: { $ne: 'google_docs' } }) };
  // The index blob is never needed here — the sync step fetches it on demand.
  const docs = await Document.find(docQuery).select('-indexedData');
  const docIds = docs.map(d => d.aiDocId).filter(Boolean);
  const tDocs = Date.now();

  await syncDocsWithAI(bot._id, docs);
  console.log(`[chat timing] widget bot=${bot._id} checks=${tChecks - t0}ms docs=${tDocs - tChecks}ms sync=${Date.now() - tDocs}ms`);

  // Derive country from request headers if available (set by CDN/proxy)
  const country = res.req?.headers?.['cf-ipcountry'] || res.req?.headers?.['x-vercel-ip-country'] || null;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  let fullAnswer = '';
  let tokenData = null;
  const startTime = Date.now();
  try {
    const aiRes = await aiPost(
      '/chat',
      {
        // Client-supplied history is intentionally NOT forwarded — it would be
        // an unguarded prompt channel. Conversation memory lives server-side
        // in the AI service, keyed per session so visitors never share state.
        question, doc_ids: docIds,
        session_id: sessionId,
        bot_id: bot._id.toString(),
        bot_type: bot.type,
        bot_name: bot.theme?.botName || bot.name,
        custom_instructions: bot.customInstructions,
        chat_model,
        connectors,
        token_budget: reservation.tokenBudget,
      },
      { responseType: 'stream', timeout: 120000 },
    );
    // The visitor's stream is closed the moment the AI service reports the
    // answer complete (its first [TOKENS] line). The service then writes
    // conversation memory and sends a final [TOKENS] with that usage added,
    // and that final figure is what is billed in the 'end' handler below.
    // Closing early takes the 1-2 s memory write off every reply.
    let finishing = null;
    const finish = () => {
      if (!finishing) {
        finishing = (async () => {
          if (!fullAnswer) {
            const fallback = "I'm sorry, I wasn't able to generate a response. Please try again.";
            res.write(`data: ${JSON.stringify({ content: fallback })}\n\n`);
            fullAnswer = fallback;
          }

          // Sources only reach a PWA app — never the embeddable widget on a
          // customer's site (file names and sheet names are the owner's business).
          const sources = await resolveSourceLinks(bot, Array.isArray(tokenData?.sources) ? tokenData.sources.slice(0, 12) : []);
          if (bot.deploymentMode === 'pwa' && sources.length) {
            res.write(`data: ${JSON.stringify({ sources })}\n\n`);
          }
          res.write('data: [DONE]\n\n');
          res.end();
          return sources;
        })();
      }
      return finishing;
    };
    const processChunk = makeStreamProcessor({
      onStatus: (status) => {
        res.write(`data: ${JSON.stringify({ status })}\n\n`);
      },
      onContent: (content) => {
        fullAnswer += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      },
      onTokens: (parsed) => { tokenData = parsed; finish().catch((e) => console.error('[chat] finish failed:', e.message)); },
    });
    aiRes.data.on('data', processChunk);
    aiRes.data.on('end', async () => {
      const latencyMs = Date.now() - startTime;
      // Billing is written below; the reservation is released right after it
      // (see the finally at the end of this handler) so the credits never
      // double count — reserved AND spent — for longer than the write takes.

      // If AI returned nothing, send a fallback so the widget never shows an empty bubble
      const sources = await finish();
      // Everything below MUST be caught: a rejection in a stream listener is
      // an unhandled promise (process-fatal on Node >= 15), and an error
      // before TokenUsage.create would silently skip billing an answer the
      // visitor already received.
      try {
        // Billing FIRST — if persistence fails partway, the token usage for
        // an answer the visitor already received is the write that must not
        // be lost (a missing Message row is cosmetic; a missing TokenUsage
        // row is free inference).
        const inputTokens = tokenData?.input || 0;
        const outputTokens = tokenData?.output || 0;
        if (inputTokens > 0 || outputTokens > 0) {
          const model = tokenData?.model || '';
          await TokenUsage.create({
            user: bot.owner,
            bot: bot._id,
            project: bot.project,
            sessionId,
            inputTokens,
            outputTokens,
            totalTokens: inputTokens + outputTokens,
            credits: tokensToCredits(inputTokens + outputTokens),
            model,
            source: 'widget',
            estimatedCostUsd: estimateCost(inputTokens, outputTokens, model),
            latencyMs,
          });
          maybeSendCreditAlerts(bot); // 90% / 100% emails, once per window
        }

        await Message.create([
          { bot: bot._id, sessionId, role: 'user', content: question },
          { bot: bot._id, sessionId, role: 'assistant', content: fullAnswer, latencyMs, sources, sourcesUsed: sources.map((x) => x.name) },
        ]);

        // Upsert session with visitor metadata
        const sessionUpdate = {
          $setOnInsert: { source: 'widget', tags: [] },
          $inc: { messageCount: 2 },
          $set: { endedAt: new Date(), ...(signedInEmail ? { userEmail: signedInEmail } : {}) },
        };
        // Only set visitor metadata on first message (insert)
        if (visitorId) sessionUpdate.$setOnInsert.visitorId = visitorId;
        if (pageUrl) sessionUpdate.$setOnInsert.pageUrl = pageUrl;
        if (referrerUrl) sessionUpdate.$setOnInsert.referrerUrl = referrerUrl;
        if (deviceType) sessionUpdate.$setOnInsert.deviceType = deviceType;
        if (browser && typeof browser === 'string') sessionUpdate.$setOnInsert.browser = browser.slice(0, 100);
        if (country) sessionUpdate.$setOnInsert.country = country;

        await Session.findOneAndUpdate(
          { bot: bot._id, sessionId },
          sessionUpdate,
          { upsert: true, new: false, includeResultMetadata: true },
        );

        // No per-session emails by design — owners are only emailed when a
        // session produces a lead (visitor shares contact details), via
        // notifyLead below and in saveLead.

        // Auto-capture lead if user typed an email in this message
        const EMAIL_RE = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/;
        const emailMatch = question.match(EMAIL_RE);
        if (emailMatch) {
          const detectedEmail = emailMatch[0].toLowerCase();
          const existing = await Lead.findOne({ bot: bot._id, sessionId });
          if (!existing) {
            const lead = await Lead.create({
              bot: bot._id,
              sessionId,
              fields: { email: detectedEmail },
            });
            notifyLead(bot, lead).catch((e) => console.error('[auto-lead] notify failed:', e.message));
          } else if (!existing.fields?.email) {
            await Lead.findByIdAndUpdate(existing._id, { $set: { 'fields.email': detectedEmail } });
          }
        }
      } catch (e) {
        console.error('[widget-chat] post-stream persistence failed:', e.message);
      }
      await reservation.release();
    });
    aiRes.data.on('error', () => {
      res.write(`data: ${JSON.stringify({ error: 'Stream error' })}\n\n`);
      res.end();
      reservation.release().catch(() => {});
    });
  } catch {
    res.write(`data: ${JSON.stringify({ error: 'AI service unavailable' })}\n\n`);
    res.end();
    await reservation.release().catch(() => {});
  }
};

// Lead fields come from an anonymous visitor form — constrain shape and size
// (max 20 string fields, bounded lengths) so exports, emails, and storage
// can't be abused with arbitrary structures.
const sanitizeLeadFields = (fields) => {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return null;
  const out = {};
  let count = 0;
  for (const [key, value] of Object.entries(fields)) {
    if (count >= 20) break;
    if (typeof key !== 'string' || !key.trim() || key.length > 50) continue;
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') continue;
    out[key.trim()] = String(value).slice(0, 500);
    count += 1;
  }
  return count > 0 ? out : null;
};

// Email and phone are the fields that get acted on (calls, follow-ups), so
// they must be real. Keys are matched loosely ("email", "Email address",
// "phone", "mobile") because lead forms are configurable per bot.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const validateLeadFields = (fields) => {
  for (const [key, value] of Object.entries(fields)) {
    const k = key.toLowerCase();
    const v = String(value).trim();
    if (!v) continue;
    if (/e-?mail/.test(k) && !EMAIL_RE.test(v)) {
      const err = new Error('Please enter a valid email address');
      err.status = 400;
      throw err;
    }
    if (/phone|mobile|whatsapp|tel\b/.test(k)) {
      const digits = v.replace(/[\s\-().]/g, '');
      if (!/^\+?\d{7,14}$/.test(digits)) {
        const err = new Error('Please enter a valid phone number (7 to 14 digits)');
        err.status = 400;
        throw err;
      }
    }
  }
};

const saveLead = async (botId, { sessionId, fields, apiKey }, req) => {
  const bot = await verifyWidgetAuth(botId, apiKey, req);

  const cleanFields = sanitizeLeadFields(fields);
  if (!cleanFields) {
    const err = new Error('At least one valid field is required');
    err.status = 400;
    throw err;
  }
  validateLeadFields(cleanFields);

  const result = await Lead.findOneAndUpdate(
    { bot: bot._id, sessionId: safeSessionId(sessionId) },
    { fields: cleanFields },
    { upsert: true, new: true, includeResultMetadata: true },
  );
  const lead = result.value;
  const wasCreated = !!result.lastErrorObject?.upserted;

  // Fire-and-forget email notification on genuinely new leads only —
  // re-submissions in the same session update the doc and don't re-notify.
  if (wasCreated) {
    notifyLead(bot, lead).catch((e) => console.error('[lead] notify failed:', e.message));
  }

  return lead;
};

const notifyLead = async (bot, lead) => {
  let recipient = bot.supportEmail;
  if (!recipient) {
    const owner = await User.findById(bot.owner).select('email').lean();
    recipient = owner?.email;
  }
  if (!recipient) return; // nothing to notify

  const rows = Object.entries(lead.fields || {})
    .map(([k, v]) => `
      <tr>
        <td style="padding: 6px 12px 6px 0; color: #666; font-size: 13px; vertical-align: top;">${escapeHtml(k)}</td>
        <td style="padding: 6px 0; color: #1a1a2e; font-size: 14px;">${escapeHtml(v || '')}</td>
      </tr>`)
    .join('');

  // Prefer the visitor's own email in Reply-To so the bot owner can just hit reply.
  const visitorEmail =
    lead.fields?.email || lead.fields?.Email || lead.fields?.email_address || null;

  await sendBrandedEmail({
    to: recipient,
    subject: `New lead from "${bot.name}"`,
    replyTo: visitorEmail || undefined,
    preheader: 'A visitor just shared their contact details with your bot.',
    heading: `New lead from ${escapeHtml(bot.name)}`,
    intro: 'Someone chatting with your bot just left their details.',
    bodyHtml: `
      <div style="background:#f6f5ff;border:1px solid #e3e1fb;border-radius:12px;padding:16px 20px;margin-bottom:16px;">
        <table style="width:100%;border-collapse:collapse;">${rows}</table>
      </div>
      <p style="margin:0;color:#7c79a0;font-size:12px;">
        Session: <code>${escapeHtml(lead.sessionId || '')}</code><br/>
        View the full conversation in your Augnovo dashboard.
      </p>`,
    cta: { label: 'Open dashboard', url: 'https://app.augnovo.com/leads' },
    footerNote: 'You received this email because your Augnovo bot captured a new lead.',
  });
};

const validateEmbed = async (apiKey, origin) => {
  if (!apiKey) {
    const err = new Error('Auth key is required');
    err.status = 400;
    throw err;
  }

  // Decrypt the key to get bot ID
  const botId = botKey.decrypt(apiKey);
  if (!botId) {
    const err = new Error('Invalid auth key');
    err.status = 401;
    throw err;
  }

  const bot = await Bot.findOne({ _id: botId, isActive: true })
    .select('apiKey publishedTheme publishedLeadCapture name supportEmail allowedDomains allowLocalhost owner publishedAt notifyOnNewConversation slug');
  if (!bot || !timingSafeEq(apiKey, bot.apiKey)) {
    // A regenerated key must revoke the old one here too, not only on chat
    const err = new Error('Bot not found or inactive');
    err.status = 401;
    throw err;
  }
  await assertOwnerActive(bot);

  // Bot must have been deployed at least once
  if (!bot.publishedAt) {
    const err = new Error('Bot has not been deployed yet');
    err.status = 403;
    throw err;
  }

  // Need at least a production domain OR localhost allowed
  if (!bot.allowedDomains?.length && !bot.allowLocalhost) {
    const err = new Error('Unauthorized');
    err.status = 401;
    throw err;
  }

  {
    let hostname = null;
    try { hostname = origin ? new URL(origin).hostname : null; } catch {}

    if (!hostname) {
      const err = new Error('Unauthorized');
      err.status = 401;
      throw err;
    }

    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';

    const allowedByDomain = bot.allowedDomains?.some(d =>
      hostname === d.domain || hostname.endsWith('.' + d.domain)
    );

    if (!allowedByDomain && !(isLocalhost && bot.allowLocalhost)) {
      const err = new Error('Unauthorized');
      err.status = 401;
      throw err;
    }
  }

  // Branding: show "Powered by Augnovo" on free plan
  const { Subscription } = require('@augnovo/db');
  const sub = await Subscription.findOne({ user: bot.owner, status: 'active' }).populate('plan').lean();
  const isFree = !sub?.plan || sub.plan.isFree;

  return {
    botId: bot._id,
    theme: bot.publishedTheme,
    name: bot.name,
    leadCapture: bot.publishedLeadCapture,
    supportEmail: bot.supportEmail,
    branding: isFree,
  };
};

const getWidgetConfigBySlug = async (slug) => {
  const bot = await Bot.findOne({ slug, isActive: true }).select('theme publishedTheme publishedLeadCapture publishedAt name apiKey supportEmail chatAuth owner');
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  await assertOwnerActive(bot);
  if (!bot.publishedAt) {
    const err = new Error('Bot has not been deployed yet');
    err.status = 403;
    throw err;
  }
  // Check plan for branding (free = show Augnovo branding, paid = custom allowed)
  const { Subscription } = require('@augnovo/db');
  const sub = await Subscription.findOne({ user: bot.owner, status: 'active' }).populate('plan').lean();
  const isFree = !sub?.plan || sub.plan.isFree;

  return {
    botId: bot._id,
    apiKey: bot.apiKey,
    theme: bot.publishedTheme,
    name: bot.name,
    leadCapture: bot.publishedLeadCapture,
    supportEmail: bot.supportEmail,
    chatAuth: { enabled: bot.chatAuth?.enabled ?? false },
    branding: isFree,
    pwa: {
      // App name is derived from the slug in the widget — not stored separately.
      // Read from bot.theme (live) not publishedTheme — app branding saves
      // immediately without requiring a deploy, unlike the chat theme.
      iconUrl: (!isFree && bot.theme?.pwaIconUrl) ? bot.theme.pwaIconUrl : null,
    },
  };
};

const submitFeedback = async (botId, { messageId, sessionId, feedback, apiKey }, req) => {
  await verifyWidgetAuth(botId, apiKey, req);

  if (!['thumbs_up', 'thumbs_down'].includes(feedback)) {
    const err = new Error('Invalid feedback value');
    err.status = 400;
    throw err;
  }

  // Find the assistant message to update - either by ID or by session (last
  // assistant message). Both identifiers are strictly typed so a smuggled
  // query object ({"$ne":null}) can never widen the match.
  let msg;
  if (messageId) {
    if (typeof messageId !== 'string' || !/^[0-9a-f]{24}$/i.test(messageId)) {
      const err = new Error('Invalid messageId');
      err.status = 400;
      throw err;
    }
    msg = await Message.findOneAndUpdate(
      { _id: messageId, bot: botId, role: 'assistant' },
      { feedback },
      { new: true },
    );
  } else if (sessionId && typeof sessionId === 'string' && SESSION_ID_RE.test(sessionId)) {
    msg = await Message.findOneAndUpdate(
      { bot: botId, sessionId, role: 'assistant' },
      { feedback },
      { new: true, sort: { createdAt: -1 } },
    );
  }

  if (!msg) {
    const err = new Error('Message not found');
    err.status = 404;
    throw err;
  }
  return { success: true, feedback };
};

module.exports = {
  reserveTokenBudget, PER_REQUEST_MAX_TOKENS, streamWidgetChat, saveLead, validateEmbed, getWidgetConfigBySlug, submitFeedback, requestMagicLink, verifyMagicLink, logoutChatSession, checkTokenLimit, checkProjectCreditLimit, tokenBudgetFor, tokenBudgetFrom };
