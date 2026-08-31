const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const FormData = require('form-data');
const { Document, Bot, TokenUsage } = require('@augnovo/db');
const { aiPost } = require('../services/aiServiceClient');

const uploadDir = path.join(__dirname, '../../uploads');

// Track which bots are currently being processed — one doc per bot at a time
// so one user uploading 5 docs doesn't block another user's single doc
const processingBots = new Set();

const processNext = async () => {
  // Find oldest queued doc whose bot is not currently processing
  const doc = await Document.findOneAndUpdate(
    { status: 'queued', bot: { $nin: [...processingBots] } },
    { status: 'processing' },
    { sort: { createdAt: 1 }, new: true },
  );
  if (!doc) return;

  processingBots.add(doc.bot.toString());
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

    const form = new FormData();
    form.append('file', fs.createReadStream(tmpPath), {
      filename: doc.originalName,
      contentType: doc.mimeType,
    });
    form.append('bot_id', doc.bot.toString());

    const { data } = await aiPost('/index', form, {
      headers: form.getHeaders(),
      timeout: 300000,
    });

    // Check doc still exists (user may have deleted it while queued)
    const still = await Document.findById(doc._id);
    if (!still) { console.log(`[queue] doc ${doc._id} deleted — skipping update`); return; }

    await Document.findByIdAndUpdate(doc._id, {
      status: 'ready',
      aiDocId: data.doc_id,
      pageCount: data.page_count,
      docTitle: data.doc_title,
      indexedData: data.indexed_data || null,
    });

    // Record token usage
    const tokensUsed = data.tokens_used;
    if (tokensUsed?.input > 0 || tokensUsed?.output > 0) {
      const bot = await Bot.findById(doc.bot);
      if (bot) {
        await TokenUsage.create({
          user: bot.owner, bot: bot._id, project: bot.project,
          inputTokens: tokensUsed.input, outputTokens: tokensUsed.output,
          totalTokens: tokensUsed.total, model: '', source: 'api',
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
