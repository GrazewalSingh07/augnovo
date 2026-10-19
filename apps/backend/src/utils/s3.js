const { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

// Credentials: explicit keys when the env has them (old setup), otherwise the
// SDK's default chain — on the London box that is the instance role, so no
// access keys live in .env at all.
const s3 = new S3Client({
  region: process.env.AWS_REGION || 'eu-north-1',
  ...(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
    ? { credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY } }
    : {}),
});

const BUCKET = process.env.AWS_S3_BUCKET || 'augnovo-uploads';

// Served back to end users through CloudFront, so the type must be right or
// a CSV opens as a binary download instead of in the browser.
const CONTENT_TYPES = {
  '.pdf': 'application/pdf',
  '.csv': 'text/csv; charset=utf-8',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.markdown': 'text/markdown; charset=utf-8',
};

const uploadToS3 = async (filePath, folder = 'documents') => {
  const fileStream = fs.createReadStream(filePath);
  const ext = path.extname(filePath);
  const key = `${folder}/${randomUUID()}${ext}`;

  await s3.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: fileStream,
    ContentType: CONTENT_TYPES[ext] || 'application/octet-stream',
  }));

  // Public URL (non-expiring)
  const url = `https://${BUCKET}.s3.${process.env.AWS_REGION || 'eu-north-1'}.amazonaws.com/${key}`;
  return { key, url };
};

const uploadBufferToS3 = async (buffer, mimeType, folder = 'icons') => {
  const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
  const key = `${folder}/${randomUUID()}.${ext}`;

  await s3.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: buffer,
    ContentType: mimeType,
  }));

  const url = `https://${BUCKET}.s3.${process.env.AWS_REGION || 'eu-north-1'}.amazonaws.com/${key}`;
  return { key, url };
};

// Remove an object we uploaded. Missing keys are not an error.
const deleteFromS3 = async (key) => {
  if (!key) return;
  await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
};

// Fetch an object to a local path with our credentials — the bucket is not
// public, so the stored fileUrl cannot simply be GET'd any more.
const downloadFromS3 = async (key, destPath) => {
  const { Body } = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    Body.on('error', reject);
    out.on('error', reject);
    out.on('finish', resolve);
    Body.pipe(out);
  });
};

// The S3 key behind a fileUrl we minted (legacy rows have no s3Key).
const keyFromFileUrl = (fileUrl) => {
  if (!fileUrl) return '';
  try {
    const u = new URL(fileUrl);
    if (!u.hostname.startsWith(`${BUCKET}.s3`)) return '';
    return decodeURIComponent(u.pathname.replace(/^\/+/, ''));
  } catch { return ''; }
};

// Where an end user (or the owner) opens an uploaded file: served by
// CloudFront on the bot's chat domain under /files/<key>, never the bucket.
// Bots without a slug fall back to the bare chat host (same distribution).
const CHAT_HOST = process.env.CHAT_HOST || 'chat.augnovo.com';
const publicFileUrl = (bot, key) => {
  if (!key) return '';
  const host = bot?.slug ? `${bot.slug}.${CHAT_HOST}` : CHAT_HOST;
  return `https://${host}/files/${key.split('/').map(encodeURIComponent).join('/')}`;
};

module.exports = { uploadToS3, uploadBufferToS3, deleteFromS3, downloadFromS3, keyFromFileUrl, publicFileUrl, BUCKET };
