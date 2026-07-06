const express = require('express');
const axios = require('axios');
const { CrawlJob, CrawledPage, Document, Bot } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const botService = require('../services/botService');
const { AI_SERVICE_URL } = require('../config');
const { estimateCost } = require('../utils/tokenCost');
const { TokenUsage } = require('@augnovo/db');

const router = express.Router();
router.use(protect);

// POST /api/bots/:botId/crawl — Start a crawl job
router.post('/:botId/crawl', async (req, res) => {
  const bot = await botService.getById(req.params.botId, req.user._id);
  const { url, maxPages = 50, maxDepth = 3 } = req.body;

  if (!url) return res.status(400).json({ message: 'URL is required' });

  // Create crawl job
  const job = await CrawlJob.create({
    bot: bot._id,
    url,
    maxPages: Math.min(maxPages, 200),
    maxDepth: Math.min(maxDepth, 5),
    status: 'crawling',
  });

  // Stream results from AI service to client
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  try {
    const aiRes = await axios.post(`${AI_SERVICE_URL}/crawl`, {
      url,
      bot_id: bot._id.toString(),
      max_pages: job.maxPages,
      max_depth: job.maxDepth,
    }, { responseType: 'stream', timeout: 600000 });

    let pagesFound = 0;
    let buffer = '';

    aiRes.data.on('data', async (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop(); // Keep incomplete line in buffer

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const data = JSON.parse(line);

          if (data.type === 'page' && data.status === 'crawled') {
            pagesFound++;
            // Save discovered page
            await CrawledPage.findOneAndUpdate(
              { bot: bot._id, url: data.url },
              {
                title: data.title || '',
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

          // Forward to client
          res.write(JSON.stringify(data) + '\n');
        } catch {}
      }
    });

    aiRes.data.on('end', async () => {
      await CrawlJob.findByIdAndUpdate(job._id, {
        status: 'completed',
        pagesFound,
        pagesCrawled: pagesFound,
        lastCompletedAt: new Date(),
      });
      res.write(JSON.stringify({ type: 'done', jobId: job._id, pagesFound }) + '\n');
      res.end();
    });

    aiRes.data.on('error', async (err) => {
      await CrawlJob.findByIdAndUpdate(job._id, { status: 'failed', errorMessage: err.message });
      res.write(JSON.stringify({ type: 'error', message: err.message }) + '\n');
      res.end();
    });

  } catch (err) {
    await CrawlJob.findByIdAndUpdate(job._id, { status: 'failed', errorMessage: err.message });
    res.write(JSON.stringify({ type: 'error', message: 'Crawl service unavailable' }) + '\n');
    res.end();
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

// POST /api/bots/:botId/crawl/index — Index selected crawled pages
router.post('/:botId/crawl/index', async (req, res) => {
  const bot = await botService.getById(req.params.botId, req.user._id);
  const { pageIds } = req.body;

  if (!pageIds?.length) return res.status(400).json({ message: 'No pages selected' });

  const pages = await CrawledPage.find({
    _id: { $in: pageIds },
    bot: bot._id,
    status: 'crawled',
  });

  const results = [];
  for (const page of pages) {
    try {
      // Re-crawl the page to get markdown (we don't store it to save DB space)
      const { data } = await axios.post(`${AI_SERVICE_URL}/crawl/index-page`, {
        bot_id: bot._id.toString(),
        url: page.url,
        title: page.title,
        markdown: '', // AI service will re-fetch
      }, { timeout: 120000 });

      // Create a Document record so it appears in Knowledge Base
      await Document.create({
        bot: bot._id,
        filename: `crawl-${page.url.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 60)}.md`,
        originalName: page.title || page.url,
        mimeType: 'text/markdown',
        status: 'ready',
        aiDocId: data.doc_id,
        pageCount: data.page_count || 1,
        docTitle: data.doc_title || page.title,
        indexedData: data.indexed_data || null,
      });

      // Update crawled page status
      await CrawledPage.findByIdAndUpdate(page._id, {
        status: 'indexed',
        aiDocId: data.doc_id,
        indexedData: data.indexed_data,
      });

      // Track token usage
      const tokensUsed = data.tokens_used;
      if (tokensUsed && (tokensUsed.input > 0 || tokensUsed.output > 0)) {
        await TokenUsage.create({
          user: bot.owner, bot: bot._id, project: bot.project,
          inputTokens: tokensUsed.input, outputTokens: tokensUsed.output,
          totalTokens: tokensUsed.total || (tokensUsed.input + tokensUsed.output),
          model: '', source: 'api',
          estimatedCostUsd: estimateCost(tokensUsed.input, tokensUsed.output, ''),
        });
      }

      results.push({ url: page.url, status: 'indexed', docId: data.doc_id });
    } catch (err) {
      await CrawledPage.findByIdAndUpdate(page._id, { status: 'failed', errorMessage: err.message });
      results.push({ url: page.url, status: 'failed', error: err.message });
    }
  }

  // Update crawl job counts
  const indexedCount = results.filter(r => r.status === 'indexed').length;
  if (indexedCount > 0) {
    await CrawlJob.findOneAndUpdate(
      { bot: bot._id, status: 'completed' },
      { $inc: { pagesIndexed: indexedCount } },
      { sort: { createdAt: -1 } },
    );
  }

  res.json({ results, indexed: indexedCount, failed: results.length - indexedCount });
});

// DELETE /api/bots/:botId/crawl/pages — Remove crawled pages
router.delete('/:botId/crawl/pages', async (req, res) => {
  await botService.getById(req.params.botId, req.user._id);
  await CrawledPage.deleteMany({ bot: req.params.botId, status: { $ne: 'indexed' } });
  res.json({ message: 'Unindexed pages cleared' });
});

module.exports = router;
