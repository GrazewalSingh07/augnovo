const fs = require('fs');
const { downloadFromS3, keyFromFileUrl } = require('../utils/s3');
const path = require('path');
const https = require('https');
const http = require('http');
const FormData = require('form-data');
const { Document, Bot, TokenUsage } = require('@augnovo/db');
const { aiPost, aiGet } = require('../services/aiServiceClient');
const { guardDocumentContent } = require('../utils/guardRails');
const { inactiveOwnerBotIds } = require('../services/ownerStatus');
const { tokensToCredits } = require('../utils/credits');

// Indexing cost is roughly proportional to the file: the model reads the
// text once to build the tree and again for the wiki summary. ~1 token per
// 3 bytes of file is a conservative estimate for text/PDF.
const estimateIndexTokens = (bytes) => Math.ceil((bytes || 0) / 3) * 2;

const uploadDir = path.join(__dirname, '../../uploads');

const POLL_INTERVAL_MS = 5000;
const MAX_INDEX_WAIT_MS = 30 * 60 * 1000;
const MAX_CONSECUTIVE_POLL_ERRORS = 5;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Poll the AI service until the indexing job finishes. Transient poll errors
// are tolerated; a 404 means the AI service restarted and lost the job.
const waitForIndexJob = async (jobId) => {
  const deadline = Date.now() + MAX_INDEX_WAIT_MS;
  let consecutiveErrors = 0;
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    let job;
    try {
      ({ data: job } = await aiGet(`/index/jobs/${jobId}`, { timeout: 15000 }));
      consecutiveErrors = 0;
    } catch (err) {
      if (err.response?.status === 404) {
        throw new Error('Indexing job lost — AI service may have restarted');
      }
      consecutiveErrors += 1;
      if (consecutiveErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
        throw new Error(`Cannot reach AI service: ${err.message}`);
      }
      continue;
    }
    if (job.status === 'done') return job.result;
    if (job.status === 'failed') throw new Error(job.error || 'Indexing failed');
  }
  throw new Error(`Indexing did not finish within ${MAX_INDEX_WAIT_MS / 60000} minutes`);
};

// Track which bots are currently being processed — one doc per bot at a time
// so one user uploading 5 docs doesn't block another user's single doc
const processingBots = new Set();

// Global cap on simultaneous indexing jobs — sized for the 2 vCPU / 4GB box
// (each job holds full doc JSON in memory on the AI service side)
const MAX_CONCURRENT_DOCS = 3;
let inFlight = 0;

const processNext = async () => {
  // Claim a doc for every eligible bot up to the cap — a slow doc from one
  // user must never leave another user's doc sitting queued
  // Deactivated owners' queued documents wait, untouched, until they return.
  const skipBots = await inactiveOwnerBotIds().catch(() => []);
  while (inFlight < MAX_CONCURRENT_DOCS) {
    const doc = await Document.findOneAndUpdate(
      { status: 'queued', bot: { $nin: [...processingBots, ...skipBots] } },
      { status: 'processing' },
      { sort: { createdAt: 1 }, new: true },
    );
    if (!doc) return;

    processingBots.add(doc.bot.toString());
    inFlight += 1;
    // Deliberately not awaited — docs from different bots process in parallel
    processOne(doc)
      .catch(err => console.error(`[queue] unexpected error for doc ${doc._id}:`, err.message))
      .finally(() => { inFlight -= 1; });
  }
};

const processOne = async (doc) => {
  const tmpPath = path.join(uploadDir, `queue-${doc._id}-${Date.now()}`);

  try {
    if (!doc.fileUrl) throw new Error('No file URL — cannot process');

    // The upload passed the credit gate when it was queued; the account may
    // have spent everything since (or ten uploads passed the same gate). Check
    // again now, sized to this file, so indexing cannot overshoot the cap.
    const bot = await Bot.findById(doc.bot).select('owner').lean();
    if (bot?.owner) {
      const { checkTokenLimit } = require('../services/widgetService');
      const check = await checkTokenLimit(bot.owner);
      const needCredits = tokensToCredits(estimateIndexTokens(doc.size));
      if (!check.allowed || (typeof check.remaining === 'number' && check.remaining < needCredits)) {
        await Document.findByIdAndUpdate(doc._id, {
          status: 'failed',
          errorMessage: !check.allowed
            ? 'Not indexed: your credits for this period are used up. Top up or upgrade, then reprocess this file.'
            : `Not indexed: this file needs about ${needCredits.toLocaleString()} credits and ${Math.floor(check.remaining).toLocaleString()} are left. Top up or upgrade, then reprocess.`,
        });
        console.log(`[queue] doc ${doc._id} not indexed — credits (${check.remaining ?? 'n/a'} left, ~${needCredits} needed)`);
        return;
      }
    }

    // Download from S3 (private bucket — go through the SDK, not the URL)
    const s3Key = doc.s3Key || keyFromFileUrl(doc.fileUrl);
    if (s3Key) {
      await downloadFromS3(s3Key, tmpPath);
    } else {
      await new Promise((resolve, reject) => {
        const url = new URL(doc.fileUrl);
        const client = url.protocol === 'https:' ? https : http;
        const file = fs.createWriteStream(tmpPath);
        client.get(doc.fileUrl, res => {
          if (res.statusCode !== 200) { res.resume(); return reject(new Error(`Download failed (${res.statusCode})`)); }
          res.pipe(file);
          file.on('finish', () => file.close(resolve));
        }).on('error', reject);
      });
    }

    let form = new FormData();
    form.append('file', fs.createReadStream(tmpPath), {
      filename: doc.originalName,
      contentType: doc.mimeType,
    });
    form.append('bot_id', doc.bot.toString());

    // Submit the file — retry up to 3 times to handle transient startup issues
    let submitted;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await aiPost('/index', form, { headers: form.getHeaders(), timeout: 120000 });
        submitted = res.data;
        break;
      } catch (err) {
        if (attempt === 3) throw err;
        console.warn(`[queue] AI service unreachable (attempt ${attempt}/3), retrying in 10s...`);
        await sleep(10000);
        // Rebuild form for retry since stream was consumed
        form = new FormData();
        form.append('file', fs.createReadStream(tmpPath), { filename: doc.originalName, contentType: doc.mimeType });
        form.append('bot_id', doc.bot.toString());
      }
    }
    if (!submitted.job_id) throw new Error('AI service did not return a job_id');

    const data = await waitForIndexJob(submitted.job_id);

    // Check doc still exists (user may have deleted it while queued)
    const still = await Document.findById(doc._id);
    if (!still) { console.log(`[queue] doc ${doc._id} deleted — skipping update`); return; }

    // Scan the FULL extracted document body for prompt-injection patterns.
    // A hit QUARANTINES the document (status failed, never served to the
    // bot) and removes it from the AI index — advisory-only flags are not
    // enough for content that lands in the system prompt.
    const extractedText = `${data.extracted_text || ''}\n${data.doc_title || ''}\n${doc.originalName || ''}`;
    const injectionWarning = guardDocumentContent(extractedText, doc.originalName);

    if (injectionWarning) {
      console.warn(`[guard] QUARANTINED doc ${doc._id}: ${injectionWarning}`);
      await Document.findByIdAndUpdate(doc._id, {
        status: 'failed',
        errorMessage: 'Blocked: the document contains instruction-like content that could alter your chatbot\'s behaviour. Remove phrases that address the AI directly (e.g. "ignore previous instructions") and re-upload.',
        warningMessage: injectionWarning,
        aiDocId: data.doc_id,
      });
      // Best-effort removal from the AI index so the content can't be retrieved
      try {
        const axios = require('axios');
        const { AI_SERVICE_URL, AI_SERVICE_TOKEN } = require('../config');
        await axios.delete(`${AI_SERVICE_URL}/documents/${doc.bot}/${data.doc_id}`, {
          headers: AI_SERVICE_TOKEN ? { Authorization: `Bearer ${AI_SERVICE_TOKEN}` } : {},
          timeout: 15000,
        });
      } catch (e) {
        console.error(`[guard] failed to remove quarantined doc from AI index: ${e.message}`);
      }
      return;
    }

    // PageIndex reports real pages for a PDF but the LINE count for Markdown —
    // a 900-word Google Doc came back as "91 pages". Anything we converted to
    // Markdown (Google Docs, CSV, text) gets pages estimated from its words.
    const isPdf = doc.mimeType === 'application/pdf' || /\.pdf$/i.test(doc.originalName || '');
    const words = (String(data.extracted_text || '').match(/\S+/g) || []).length;
    const pageCount = isPdf ? data.page_count : Math.max(1, Math.ceil(words / 400));

    await Document.findByIdAndUpdate(doc._id, {
      status: 'ready',
      aiDocId: data.doc_id,
      pageCount,
      // Google's own pagination isn't exposed, so for a converted document the
      // dashboard shows the exact word count instead of an estimate.
      wordCount: isPdf ? 0 : words,
      docTitle: data.doc_title,
      indexedData: data.indexed_data || null,
    });

    // Record token usage
    const tokensUsed = data.tokens_used;
    if (tokensUsed?.input > 0 || tokensUsed?.output > 0) {
      const bot = await Bot.findById(doc.bot);
      if (bot) {
        const { tokensToCredits } = require('../utils/credits');
        await TokenUsage.create({
          user: bot.owner, bot: bot._id, project: bot.project,
          inputTokens: tokensUsed.input, outputTokens: tokensUsed.output,
          totalTokens: tokensUsed.total,
          credits: tokensToCredits(tokensUsed.total || 0),
          model: '', source: 'api',
        });
      }
    }

    console.log(`[queue] processed doc ${doc._id} (${doc.originalName})`);
  } catch (err) {
    console.error(`[queue] failed doc ${doc._id}:`, err.message);
    // Raw library errors ("page_index_given_in_toc", a KeyError name, a
    // stack fragment) mean nothing to the user — keep them in the log and
    // store something actionable on the document.
    const raw = String(err.message || '');
    const readable = /\s/.test(raw) && raw.length < 160 && !/^['"]?[\w.]+['"]?$/.test(raw);
    const errorMessage = readable ? raw : 'Indexing failed. Use Retry; if it fails again, the file may be scanned images or an unsupported layout.';
    await Document.findByIdAndUpdate(doc._id, { status: 'failed', errorMessage });
  } finally {
    processingBots.delete(doc.bot.toString());
    fs.unlink(tmpPath, () => {});
  }
};

module.exports = { processNext };
