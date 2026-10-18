const path = require('path');
const fs = require('fs');
const FormData = require('form-data');
const { Bot, Document, TokenUsage, Connector, CrawledPage, CrawlJob } = require('@augnovo/db');
const { aiPost } = require('./aiServiceClient');
const { uploadToS3, publicFileUrl, keyFromFileUrl } = require('../utils/s3');

const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const ensureBotOwnership = async (botId, userId) => {
  const bot = await Bot.findOne({ _id: botId, owner: userId, deletedAt: null });
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  return bot;
};

const list = async (botId, userId) => {
  await ensureBotOwnership(botId, userId);
  const [bot, docs] = await Promise.all([
    Bot.findById(botId).select('slug').lean(),
    Document.find({ bot: botId }).sort({ createdAt: -1 }).lean(),
  ]);
  // A website entry lists every crawled page that was indexed into it, so
  // the owner can see exactly what the bot knows — not just a count.
  const siteDocIds = docs.filter((d) => d.aiDocId && (String(d.filename || '').startsWith('site-') || String(d.originalName || '').endsWith('(website)'))).map((d) => d.aiDocId);
  const pagesByDoc = {};
  if (siteDocIds.length) {
    const pages = await CrawledPage.find({ bot: botId, aiDocId: { $in: siteDocIds }, status: 'indexed' }).select('aiDocId url title wordCount').sort({ url: 1 }).lean();
    for (const p of pages) (pagesByDoc[p.aiDocId] ||= []).push({ url: p.url, title: p.title || '', wordCount: p.wordCount || 0 });
  }
  // The bucket is private: expose the CloudFront link, never the S3 URL
  return docs.map((d) => ({
    ...d,
    fileUrl: d.source === 'google_docs' ? '' : publicFileUrl(bot, d.s3Key || keyFromFileUrl(d.fileUrl)),
    ...(pagesByDoc[d.aiDocId] ? { pages: pagesByDoc[d.aiDocId] } : {}),
  }));
};

const create = async (botId, userId, file) => {
  await ensureBotOwnership(botId, userId);

  // Same file again (name + size) on the same bot: refuse while a copy is
  // queued/processing/ready — users re-upload in doubt and end up with
  // duplicates. A previously FAILED copy is replaced so retrying works.
  const dup = await Document.findOne({ bot: botId, originalName: file.originalname, size: file.size, source: { $ne: 'google_docs' } })
    .select('_id status').lean();
  if (dup && dup.status !== 'failed') {
    const err = new Error(`"${file.originalname}" is already in this bot's knowledge base${dup.status === 'ready' ? '' : ' and is still being indexed'}.`);
    err.status = 409;
    throw err;
  }
  if (dup) await Document.deleteOne({ _id: dup._id });

  // Upload to S3 first — queue worker needs the S3 URL
  let s3Url = '';
  let s3Key = '';
  try {
    const result = await uploadToS3(file.path, `bots/${botId}`);
    s3Url = result.url;
    s3Key = result.key;
  } catch (err) {
    console.error('S3 upload failed:', err.message);
  }

  // Create with "queued" — the cron worker picks it up
  const doc = await Document.create({
    bot: botId,
    filename: file.filename,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    status: 'queued',
    fileUrl: s3Url,
    s3Key: s3Key,
  });

  // Clean up local temp file — processing uses S3
  fs.unlink(file.path, () => {});
  // Never hand the raw bucket URL to a client — the bucket is private and the
  // link the owner may open is the CloudFront one (see list()).
  const bot = await Bot.findById(botId).select('slug').lean();
  return { ...doc.toObject(), fileUrl: publicFileUrl(bot, s3Key || keyFromFileUrl(s3Url)) };
};

const processDocument = async (doc, file, botId) => {
  try {
    const form = new FormData();
    form.append('file', fs.createReadStream(file.path), {
      filename: file.originalname,
      contentType: file.mimetype,
    });
    form.append('bot_id', botId);
    const { data } = await aiPost('/index', form, {
      headers: form.getHeaders(),
      timeout: 300000,
    });
    await Document.findByIdAndUpdate(doc._id, {
      status: 'ready',
      aiDocId: data.doc_id,
      pageCount: data.page_count,
      docTitle: data.doc_title,
      indexedData: data.indexed_data || null,
    });

    // Record indexing token usage from AI service
    const tokensUsed = data.tokens_used;
    if (tokensUsed && (tokensUsed.input > 0 || tokensUsed.output > 0)) {
      const bot = await Bot.findById(doc.bot);
      if (bot) {
        await TokenUsage.create({
          user: bot.owner,
          bot: bot._id,
          project: bot.project,
          inputTokens: tokensUsed.input,
          outputTokens: tokensUsed.output,
          totalTokens: tokensUsed.total,
          model: '',
          source: 'api',
        });
      }
    }
  } catch (err) {
    await Document.findByIdAndUpdate(doc._id, {
      status: 'failed',
      errorMessage: err.message,
    });
  } finally {
    fs.unlink(file.path, () => {});
  }
};

// Deleting knowledge is a HARD delete everywhere it lives: the Document
// record (so storage frees up at once), the original file in S3, and the
// AI service's indexed copy. Nothing is retained after the user removes it.
const remove = async (docId, botId, userId) => {
  await ensureBotOwnership(botId, userId);
  const doc = await Document.findOneAndDelete({ _id: docId, bot: botId });
  if (!doc) {
    const err = new Error('Document not found');
    err.status = 404;
    throw err;
  }
  await purgeStoredCopies(doc);
  // A connector-sourced doc (Google Docs) would just be re-synced back —
  // deleting the copy means disconnecting the source.
  if (doc.connector) {
    await Connector.deleteOne({ _id: doc.connector, bot: botId });
  }
  // A website document was built from crawled pages that are flagged
  // "indexed" and point at its AI doc id. Those pages are no longer indexed.
  if (doc.aiDocId) {
    await CrawledPage.updateMany(
      { bot: botId, aiDocId: doc.aiDocId },
      { $set: { status: 'crawled', aiDocId: null } },
    ).catch((e) => console.error(`[documents] crawl page reset failed for ${doc._id}:`, e.message));
  }
};

// Everything a bot knows, gone everywhere it lives: Document rows, their S3
// files and AI index copies, connectors, crawled pages and crawl jobs, and
// finally the bot's whole workspace on the AI service (which also catches
// half-indexed or orphaned copies the per-document path can't see). Used when
// a bot or its project is deleted. Best-effort on the remote copies — the
// records go regardless, so a storage hiccup never blocks the delete.
const purgeBotKnowledge = async (botId) => {
  const docs = await Document.find({ bot: botId }).select('bot s3Key aiDocId').lean();
  await Promise.all(docs.map((d) => purgeStoredCopies(d))).catch(() => {});
  await Promise.all([
    Document.deleteMany({ bot: botId }),
    Connector.deleteMany({ bot: botId }),
    CrawledPage.deleteMany({ bot: botId }),
    CrawlJob.deleteMany({ bot: botId }),
  ]);
  const { aiDelete } = require('./aiServiceClient');
  await aiDelete(`/bots/${botId}`, { timeout: 30000 })
    .catch((e) => console.error(`[documents] AI workspace purge failed for bot ${botId}:`, e.response?.data?.message || e.message));
};

// Best-effort removal of the file and the index; failures are logged, never
// surfaced (the record is already gone and the user must not see an error
// for a delete that, from their side, succeeded).
const purgeStoredCopies = async (doc) => {
  const { deleteFromS3 } = require('../utils/s3');
  const { aiDelete } = require('./aiServiceClient');
  if (doc.s3Key) {
    await deleteFromS3(doc.s3Key).catch((e) => console.error(`[documents] S3 delete failed for ${doc._id}:`, e.message));
  }
  if (doc.aiDocId) {
    await aiDelete(`/documents/${doc.bot}/${doc.aiDocId}`, { timeout: 15000 })
      .catch((e) => console.error(`[documents] AI index delete failed for ${doc._id}:`, e.response?.data?.message || e.message));
  }
};

const reprocess = async (docId, botId, userId) => {
  await ensureBotOwnership(botId, userId);
  const doc = await Document.findOne({ _id: docId, bot: botId });
  if (!doc) {
    const err = new Error('Document not found');
    err.status = 404;
    throw err;
  }
  if (!doc.s3Key && !doc.fileUrl) {
    const err = new Error('No file available for reprocessing');
    err.status = 400;
    throw err;
  }

  // Queue it — cron worker will pick it up
  doc.status = 'queued';
  doc.aiDocId = null;
  doc.pageCount = 0;
  doc.indexedData = null;
  await doc.save();

  return doc;
};

module.exports = {
  purgeStoredCopies, purgeBotKnowledge, list, create, remove, reprocess, uploadDir };
