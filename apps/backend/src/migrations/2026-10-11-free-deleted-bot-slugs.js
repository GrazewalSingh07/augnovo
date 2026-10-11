/**
 * Deleted bots kept their slug, so a customer could not reuse a bot name
 * after deleting the bot. Unset the slug on every soft-deleted bot and keep
 * it as formerSlug. Idempotent.
 *
 *   node src/migrations/2026-10-11-free-deleted-bot-slugs.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { Bot } = require('@augnovo/db');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const bots = await Bot.find({ deletedAt: { $ne: null }, slug: { $exists: true, $ne: null } }).select('slug').lean();
  for (const b of bots) {
    await Bot.updateOne({ _id: b._id }, { $set: { formerSlug: b.slug }, $unset: { slug: 1 } });
  }
  console.log(`freed ${bots.length} slug(s) from deleted bots`);
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
