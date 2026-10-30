const express = require('express');
const { CrawlJob, CrawledPage, Document, Bot } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { getForUser } = require('../services/entitlementsService');
const botService = require('../services/botService');
const { aiPost } = require('../services/aiServiceClient');
const { estimateCost } = require('../utils/tokenCost');
const { TokenUsage } = require('@augnovo/db');
const { validateCrawlUrl } = require('../utils/validateUrl');
const { containsInjection } = require('../utils/guardRails');
const { requireCredits, assertStorageFor } = require('../middleware/entitlements');

// Absolute ceiling regardless of plan — a runaway crawl is bounded by credits
// (requireCredits + the per-request budget), this just stops one request from
// queueing an unbounded job. Must be >= the largest plan's pagesPerCrawl,
// otherwise the plan promises pages it can never deliver.
const MAX_PAGES_PER_CRAWL = 1000;

const router = express.Router();
router.use(protect);

// Crawling and site-indexing hold long AI-service calls — cap per user
const rateLimit = require('express-rate-limit');
const crawlLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?._id || req.ip),
  message: { message: 'Too many crawl requests — please wait a few minutes.' },
});

// POST /api/bots/:botId/crawl/discover — list a site's pages before crawling
// (sitemap, else links from the start page) so the owner can pick which
// ones to spend their page allowance on.
router.post('/:botId/crawl/discover', crawlLimiter, async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  const { url } = req.body;
  if (!url) return res.status(400).json({ message: 'URL is required' });
  let normalizedUrl;
  try { normalizedUrl = await validateCrawlUrl(url); } catch (e) {
    return res.status(400).json({ message: e.message });
  }
  try {
    const { data } = await aiPost('/crawl/discover', { url: normalizedUrl, bot_id: req.params.botId, max_pages: 300 }, { timeout: 45000 });
    const host = new URL(normalizedUrl).hostname.replace(/^www\./, '');
    const seen = new Set();
    const urls = (data?.urls || []).filter((u) => {
      try {
        const p = new URL(u);
        if (p.hostname.replace(/^www\./, '') !== host) return false;
        const key = p.origin + p.pathname.replace(/\/$/, '');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      } catch { return false; }
    });
    res.json({ url: normalizedUrl, urls, source: data?.source || 'none', error: typeof data?.error === 'string' ? data.error : null });
  } catch (e) {
    console.error('[crawl] discover failed:', e.message);
    res.json({ url: normalizedUrl, urls: [], source: 'none' });
  }
});

// POST /api/bots/:botId/crawl — Start a crawl job
// Crawling and indexing spend AI-service tokens on our bill — same credit
// gate as chat (requireCredits → structured 402 → upgrade/top-up modal).
router.post('/:botId/crawl', crawlLimiter, requireCredits, async (req, res) => {
  const bot = await botService.getById(req.params.botId, req.user._id);
  const { url, maxPages, maxDepth } = req.body;
  // Optional exact page list from the discover step — same host only.
  const pickedRaw = Array.isArray(req.body.urls) ? req.body.urls.filter((u) => typeof u === 'string').slice(0, MAX_PAGES_PER_CRAWL) : [];

  if (!url) return res.status(400).json({ message: 'URL is required' });

  // Use the NORMALIZED url from validation everywhere downstream — the raw
  // body value must not survive the check it just passed.
  let normalizedUrl;
  try { normalizedUrl = await validateCrawlUrl(url); } catch (e) {
    return res.status(400).json({ message: e.message });
  }

  // NaN-safe numeric clamps ("abc" through Math.min used to propagate NaN
  // into the job and the crawler payload).
  const wantPages = Math.min(Math.max(parseInt(maxPages, 10) || 50, 1), MAX_PAGES_PER_CRAWL);
  const wantDepth = Math.min(Math.max(parseInt(maxDepth, 10) || 3, 1), 5);

  // Silently clamp maxPages by the user's plan. Frontend already caps the
  // dropdown to the plan limit; this is defense-in-depth for API abuse.
  const ent = await getForUser(req.user._id);
  const planCap = Math.min(ent.limits?.pagesPerCrawl || 10, MAX_PAGES_PER_CRAWL);
  const host = new URL(normalizedUrl).hostname.replace(/^www\./, '');
  const picked = pickedRaw.filter((u) => { try { return new URL(u).hostname.replace(/^www\./, '') === host; } catch { return false; } }).slice(0, planCap);
  const effectiveMax = picked.length ? picked.length : Math.min(wantPages, planCap);

  // Create crawl job
  const job = await CrawlJob.create({
    bot: bot._id,
    url: normalizedUrl,
    maxPages: effectiveMax,
    maxDepth: wantDepth,
    status: 'crawling',
  });

  // Stream results from AI service to client
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  let cancelled = false;

  // Detect client disconnect (user cancelled) — mark the job cancelled.
  // Node fires 'close' on the request after a NORMAL completion too, so the
  // res.writableEnded guard is load-bearing: without it every successful
  // crawl was overwritten to cancelled/0-pages moments after being marked
  // completed. Not async — an awaited rejection here would be unhandled.
  req.on('close', () => {
    if (cancelled || res.writableEnded) return;
    cancelled = true;
    CrawlJob.findByIdAndUpdate(job._id, {
      status: 'cancelled',
      pagesFound: 0,
      pagesCrawled: 0,
    }).catch((err) => console.error('[crawl] cancel-status write failed:', err.message));
  });

  try {
    res.write(JSON.stringify({ type: 'status', message: `Crawling up to ${effectiveMax} pages…`, planCap, requested: wantPages }) + '\n');

    const aiRes = await aiPost('/crawl', {
      url: normalizedUrl,
      bot_id: bot._id.toString(),
      max_pages: job.maxPages,
      max_depth: picked.length ? 0 : job.maxDepth,
      urls: picked,
    }, { responseType: 'stream', timeout: 600000 });

    // If client already disconnected before AI stream started, abort it
    req.on('close', () => { try { aiRes.data.destroy(); } catch {} });

    let pagesFound = 0;
    let buffer = '';

    // All DB writes and client writes are serialized through this queue.
    // Node does NOT await stream listeners: an async 'data' handler suspends
    // at its first await while the next chunk's handler starts, interleaving
    // page upserts, emitting NDJSON lines out of order, and leaking any
    // rejection as an unhandled promise (process-fatal on Node >= 15).
    let pipeline = Promise.resolve();

    const handleLine = async (line) => {
      let data;
      try { data = JSON.parse(line); } catch { return; }

      if (data.type === 'page' && data.status === 'crawled') {
        pagesFound++;
        await CrawledPage.findOneAndUpdate(
          { bot: bot._id, url: data.url },
          {
            title: data.title || '',
            markdown: data.markdown || '',
            contentHash: data.content_hash || '',
            wordCount: data.word_count || 0,
            status: 'crawled',
            lastCrawledAt: new Date(),
          },
          { upsert: true, new: true },
        );
      } else if (data.type === 'page' && data.status === 'failed') {
        await CrawledPage.findOneAndUpdate(
          { bot: bot._id, url: data.url },
          { status: 'failed', errorMessage: data.error },
          { upsert: true },
        );
      }

      const { markdown: _md, ...clientData } = data;
      if (!res.writableEnded) res.write(JSON.stringify(clientData) + '\n');
    };

    aiRes.data.on('data', (chunk) => {
      if (cancelled) { try { aiRes.data.destroy(); } catch {} return; }
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        pipeline = pipeline
          .then(() => handleLine(line))
          .catch((err) => console.error('[crawl] page persist failed:', err.message));
      }
    });

    aiRes.data.on('end', () => {
      // Wait for queued page writes to land before declaring the job done.
      pipeline = pipeline.then(async () => {
        if (cancelled) return;
        await CrawlJob.findByIdAndUpdate(job._id, {
          status: 'completed',
          pagesFound,
          pagesCrawled: pagesFound,
          lastCompletedAt: new Date(),
        });
        if (!res.writableEnded) {
          res.write(JSON.stringify({ type: 'done', jobId: job._id, pagesFound }) + '\n');
          res.end();
        }
      }).catch((err) => console.error('[crawl] completion write failed:', err.message));
    });

    aiRes.data.on('error', (err) => {
      pipeline = pipeline.then(async () => {
        if (cancelled) return;
        await CrawlJob.findByIdAndUpdate(job._id, { status: 'failed', errorMessage: err.message });
        if (!res.writableEnded) {
          res.write(JSON.stringify({ type: 'error', message: err.message }) + '\n');
          res.end();
        }
      }).catch((e) => console.error('[crawl] failure write failed:', e.message));
    });

  } catch (err) {
    if (!cancelled) {
      await CrawlJob.findByIdAndUpdate(job._id, { status: 'failed', errorMessage: err.message });
      if (!res.writableEnded) {
        res.write(JSON.stringify({ type: 'error', message: 'Crawl service unavailable' }) + '\n');
        res.end();
      }
    }
  }
});

// GET /api/bots/:botId/crawl/pages — List crawled pages
router.get('/:botId/crawl/pages', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  const pages = await CrawledPage.find({ bot: req.params.botId })
    .sort({ createdAt: -1 })
    .select('-indexedData')
    .lean();
  res.json(pages);
});

// GET /api/bots/:botId/crawl/jobs — List crawl jobs
router.get('/:botId/crawl/jobs', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  const jobs = await CrawlJob.find({ bot: req.params.botId }).sort({ createdAt: -1 }).limit(10).lean();
  res.json(jobs);
});

// POST /api/bots/:botId/crawl/index — Index selected crawled pages as ONE structured site document
router.post('/:botId/crawl/index', crawlLimiter, requireCredits, async (req, res) => {
  const bot = await botService.getById(req.params.botId, req.user._id);
  const { pageIds } = req.body;

  if (!pageIds?.length) return res.status(400).json({ message: 'No pages selected' });

  const pages = await CrawledPage.find({
    _id: { $in: pageIds },
    bot: bot._id,
    status: 'crawled',
  });

  const withContent = pages.filter(p => (p.markdown || '').trim().length > 0);
  if (!withContent.length) {
    return res.status(400).json({
      message: 'No selected pages have crawled content. Re-crawl the site and try again.',
    });
  }

  // Crawled pages can carry third-party text (comments, forums, reviews).
  // Pages with instruction-like content are excluded from indexing — this
  // content lands in the bot's system prompt, so advisory flags don't cut it.
  const blocked = withContent.filter(p => containsInjection(`${p.title || ''}\n${p.markdown || ''}`));
  const usable = withContent.filter(p => !blocked.includes(p));
  if (!usable.length) {
    return res.status(400).json({
      message: 'All selected pages contain instruction-like content that could alter your chatbot\'s behaviour, so they were not indexed.',
      blockedUrls: blocked.map(p => p.url),
    });
  }

  // Crawled pages count toward knowledge storage like any upload: the
  // markdown we index is what we keep. Check before spending AI credits.
  const siteBytes = usable.reduce((n, p) => n + Buffer.byteLength(p.markdown || '', 'utf8'), 0);
  try {
    await assertStorageFor(req.user._id, siteBytes, 'these pages');
  } catch (e) {
    if (e.status === 402 && typeof e.toResponse === 'function') return res.status(402).json(e.toResponse());
    throw e;
  }

  // Credits, sized to what will be indexed — the request gate only knew the
  // account had SOME credits left.
  {
    const { checkTokenLimit } = require('../services/widgetService');
    const { tokensToCredits } = require('../utils/credits');
    const check = await checkTokenLimit(req.user._id);
    const needCredits = tokensToCredits(Math.ceil(siteBytes / 3) * 2);
    if (!check.allowed || (typeof check.remaining === 'number' && check.remaining < needCredits)) {
      return res.status(402).json({
        code: 'CREDITS_EXHAUSTED',
        message: !check.allowed
          ? 'Your credits for this period are used up. Top up or upgrade to index these pages.'
          : `Indexing these pages needs about ${needCredits.toLocaleString()} credits and ${Math.floor(check.remaining).toLocaleString()} are left. Index fewer pages, or top up.`,
      });
    }
  }

  // Site URL = the base of the first selected page's URL (host + scheme)
  const sample = new URL(usable[0].url);
  const siteUrl = `${sample.protocol}//${sample.host}`;
  const siteHost = sample.host;

  try {
    const { data } = await aiPost('/crawl/index-site', {
      bot_id: bot._id.toString(),
      site_url: siteUrl,
      pages: usable.map(p => ({ url: p.url, title: p.title, markdown: p.markdown })),
    }, { timeout: 600000 });

    // One Document per site. Indexing the same site again UPDATES it: the
    // previous index and stored copy are purged and the record is reused,
    // so a bot never carries two copies of one website.
    const siteFields = {
      filename: `site-${siteHost}.md`,
      originalName: `${siteHost} (website)`,
      mimeType: 'text/markdown',
      size: siteBytes,
      status: 'ready',
      aiDocId: data.doc_id,
      // data.page_count is the AI service's line count for markdown — the
      // number a user recognises is how many site pages went in.
      pageCount: usable.length,
      docTitle: data.doc_title || siteHost,
      indexedData: data.indexed_data || null,
      errorMessage: undefined,
    };
    const { purgeStoredCopies } = require('../services/documentService');
    const previous = await Document.find({ bot: bot._id, filename: `site-${siteHost}.md` }).sort({ createdAt: 1 });
    if (previous.length) {
      // keep the oldest record (stable id), drop any extra duplicates
      const [keep, ...extras] = previous;
      for (const d of [keep, ...extras]) {
        if (d.aiDocId && d.aiDocId !== data.doc_id) await purgeStoredCopies(d).catch(() => {});
      }
      if (extras.length) await Document.deleteMany({ _id: { $in: extras.map((d) => d._id) } });
      await Document.updateOne({ _id: keep._id }, { $set: siteFields });
      // pages from the earlier run that were not re-included are no longer indexed
      await CrawledPage.updateMany({ bot: bot._id, aiDocId: { $in: previous.map((d) => d.aiDocId).filter(Boolean) }, _id: { $nin: usable.map((p) => p._id) } }, { $set: { status: 'crawled', aiDocId: null } });
    } else {
      await Document.create({ bot: bot._id, ...siteFields });
    }

    // Point every included CrawledPage at the same site-level doc
    await CrawledPage.updateMany(
      { _id: { $in: usable.map(p => p._id) } },
      { status: 'indexed', aiDocId: data.doc_id },
    );

    const tokensUsed = data.tokens_used;
    if (tokensUsed && (tokensUsed.input > 0 || tokensUsed.output > 0)) {
      const { tokensToCredits } = require('../utils/credits');
      const totalTok = tokensUsed.total || (tokensUsed.input + tokensUsed.output);
      await TokenUsage.create({
        user: bot.owner, bot: bot._id, project: bot.project,
        inputTokens: tokensUsed.input, outputTokens: tokensUsed.output,
        totalTokens: totalTok,
        credits: tokensToCredits(totalTok),
        model: '', source: 'api',
        estimatedCostUsd: estimateCost(tokensUsed.input, tokensUsed.output, ''),
      });
    }

    await CrawlJob.findOneAndUpdate(
      { bot: bot._id, status: 'completed' },
      { $inc: { pagesIndexed: usable.length } },
      { sort: { createdAt: -1 } },
    );

    res.json({
      indexed: usable.length,
      skipped: pages.length - usable.length,
      docId: data.doc_id,
    });
  } catch (err) {
    const msg = err.response?.data?.detail || err.message;
    await CrawledPage.updateMany(
      { _id: { $in: usable.map(p => p._id) } },
      { errorMessage: msg },
    );
    res.status(500).json({ message: `Site indexing failed: ${msg}` });
  }
});

// DELETE /api/bots/:botId/crawl/pages — Remove crawled pages
router.delete('/:botId/crawl/pages', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  await CrawledPage.deleteMany({ bot: req.params.botId, status: { $ne: 'indexed' } });
  res.json({ message: 'Unindexed pages cleared' });
});

module.exports = router;
