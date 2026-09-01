const crypto = require('crypto');

const ALGORITHM = 'aes-256-cbc';
// Hash the secret to guarantee exactly 32 bytes
const RAW_SECRET = process.env.BOT_KEY_SECRET || 'augnovo-default-bot-key-secret';
const KEY = crypto.createHash('sha256').update(RAW_SECRET).digest();

function encrypt(botId) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
  let encrypted = cipher.update(botId, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + encrypted;
}

function decrypt(key) {
  try {
    if (!key || key.length < 33) return null;
    const iv = Buffer.from(key.slice(0, 32), 'hex');
    const encrypted = key.slice(32);
    const decipher = crypto.createDecipheriv(ALGORITHM, KEY, iv);
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return null;
  }
}

module.exports = { encrypt, decrypt };
