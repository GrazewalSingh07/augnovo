const path = require('path');
const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const { Bot, Document } = require('@augnovo/db');
const { AI_SERVICE_URL } = require('../config');
const { uploadToS3 } = require('../utils/s3');

const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const ensureBotOwnership = async (botId, userId) => {
  const bot = await Bot.findOne({ _id: botId, owner: userId });
  if (!bot) {
    const err = new Error('Bot not found');
    err.status = 404;
    throw err;
  }
  return bot;
};

const list = async (botId, userId) => {
  await ensureBotOwnership(botId, userId);
  return Document.find({ bot: botId }).sort({ createdAt: -1 });
};

const create = async (botId, userId, file) => {
  await ensureBotOwnership(botId, userId);

  // Upload to S3
  let s3Url = '';
  let s3Key = '';
  try {
    const result = await uploadToS3(file.path, `bots/${botId}`);
    s3Url = result.url;
    s3Key = result.key;
  } catch (err) {
    console.error('S3 upload failed, storing locally:', err.message);
  }

  const doc = await Document.create({
    bot: botId,
    filename: file.filename,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    fileUrl: s3Url,
    s3Key: s3Key,
  });

  processDocument(doc, file, botId.toString()).catch(console.error);
  return doc;
};

const processDocument = async (doc, file, botId) => {
  try {
    const form = new FormData();
    form.append('file', fs.createReadStream(file.path), {
      filename: file.originalname,
      contentType: file.mimetype,
    });
    form.append('bot_id', botId);
    const { data } = await axios.post(`${AI_SERVICE_URL}/index`, form, {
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
  } catch (err) {
    await Document.findByIdAndUpdate(doc._id, {
      status: 'failed',
      errorMessage: err.message,
    });
  } finally {
    fs.unlink(file.path, () => {});
  }
};

const remove = async (docId, botId, userId) => {
  await ensureBotOwnership(botId, userId);
  const doc = await Document.findOneAndDelete({ _id: docId, bot: botId });
  if (!doc) {
    const err = new Error('Document not found');
    err.status = 404;
    throw err;
  }
};

module.exports = { list, create, remove, uploadDir };
