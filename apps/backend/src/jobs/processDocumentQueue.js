const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const FormData = require('form-data');
const { Document, Bot, TokenUsage } = require('@augnovo/db');
const { aiPost, aiGet } = require('../services/aiServiceClient');
const { guardDocumentContent } = require('../utils/guardRails');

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
  while (inFlight < MAX_CONCURRENT_DOCS) {
    const doc = await Document.findOneAndUpdate(
      { status: 'queued', bot: { $nin: [...processingBots] } },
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

    // Download from S3
    await new Promise((resolve, reject) => {
      const url = new URL(doc.fileUrl);
      const client = url.protocol === 'https:' ? https : http;
      const file = fs.createWriteStream(tmpPath);
      client.get(doc.fileUrl, res => {
        res.pipe(file);
        file.on('finish', () => file.close(resolve));
      }).on('error', reject);
    });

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

    // Scan extracted text for prompt injection patterns
    const extractedText = data.extracted_text || data.doc_title || '';
    const injectionWarning = guardDocumentContent(extractedText, doc.originalName);

    await Document.findByIdAndUpdate(doc._id, {
      status: 'ready',
      aiDocId: data.doc_id,
      pageCount: data.page_count,
      docTitle: data.doc_title,
      indexedData: data.indexed_data || null,
      ...(injectionWarning ? { warningMessage: injectionWarning } : {}),
    });
    if (injectionWarning) console.warn(`[guard] ${injectionWarning}`);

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
    await Document.findByIdAndUpdate(doc._id, { status: 'failed', errorMessage: err.message });
  } finally {
    processingBots.delete(doc.bot.toString());
    fs.unlink(tmpPath, () => {});
  }
};

module.exports = { processNext };
