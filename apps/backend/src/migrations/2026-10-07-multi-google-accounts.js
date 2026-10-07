/**
 * Multi-account Google connections.
 *
 *  1. Drops the old `user_1` UNIQUE index on googleconnections — it allowed
 *     only one Google account per customer, which is what stopped a second
 *     account being connected at all.
 *  2. Builds the new (user, googleSub) unique index + a plain user index.
 *  3. Backfills `config.auth.connection` / `.email` on existing OAuth
 *     connectors so each keeps reading with the account it was created on,
 *     instead of silently following whatever account is connected now.
 *
 * Safe to re-run.
 *   node apps/backend/src/migrations/2026-10-07-multi-google-accounts.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const { connectDB: connect, mongoose } = require('@augnovo/db/src/connection');

async function migrate() {
  await connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const conns = db.collection('googleconnections');
  const connectors = db.collection('connectors');

  const indexes = await conns.indexes();
  const legacy = indexes.find((i) => i.name === 'user_1' && i.unique);
  if (legacy) {
    await conns.dropIndex('user_1');
    console.log('dropped unique index user_1 (one Google account per user)');
  } else {
    console.log('no legacy unique index to drop');
  }

  await conns.createIndex(
    { user: 1, googleSub: 1 },
    { unique: true, partialFilterExpression: { googleSub: { $type: 'string', $gt: '' } }, name: 'user_1_googleSub_1' },
  );
  await conns.createIndex({ user: 1 }, { name: 'user_1_plain' });
  console.log('created (user, googleSub) unique index + user index');

  // Bind existing OAuth connectors to the account they were created with.
  const pending = await connectors.find({
    'config.auth.type': 'oauth',
    $or: [{ 'config.auth.connection': { $exists: false } }, { 'config.auth.connection': null }],
  }).project({ 'config.auth.user': 1 }).toArray();

  let bound = 0;
  let orphan = 0;
  for (const c of pending) {
    const userId = c.config?.auth?.user;
    if (!userId) { orphan += 1; continue; }
    // At migration time a user still has exactly one connection, so the
    // oldest (only) row is unambiguously the one the connector was made on.
    const conn = await conns.find({ user: userId }).sort({ createdAt: 1 }).limit(1).next();
    if (!conn) { orphan += 1; continue; }
    await connectors.updateOne(
      { _id: c._id },
      { $set: { 'config.auth.connection': conn._id, 'config.auth.email': conn.googleEmail || '' } },
    );
    bound += 1;
  }
  console.log(`connectors bound to their Google account: ${bound}${orphan ? `, left unbound (no connection found): ${orphan}` : ''}`);

  await mongoose.disconnect();
  console.log('\n✅ migration complete');
}

if (require.main === module) {
  migrate().catch((e) => { console.error('Migration failed:', e.message); process.exit(1); });
}

module.exports = { migrate };
