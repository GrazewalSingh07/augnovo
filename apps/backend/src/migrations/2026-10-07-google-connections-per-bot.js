/**
 * Google connections become per-BOT.
 *
 * An agency's bots belong to different clients, so a Google account connected
 * for one client's bot must not be listed or usable on another's. Each
 * connection row now carries the bot it was connected for.
 *
 *  1. Binds every existing connection to the bot of the connector(s) using it.
 *     A connection used by connectors on several bots is cloned, one row per
 *     bot, so nothing stops working; each row keeps the same refresh token.
 *  2. Repoints those connectors at the row for their own bot.
 *  3. Replaces the (user, googleSub) unique index with (bot, googleSub).
 *
 * Connections with no connector are left with bot: null. They are invisible to
 * every query, so the owner simply signs in again on the bot that needs them.
 *
 * Safe to re-run.
 *   node apps/backend/src/migrations/2026-10-07-google-connections-per-bot.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const { connectDB: connect, mongoose } = require('@augnovo/db/src/connection');

async function migrate() {
  await connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const conns = db.collection('googleconnections');
  const connectors = db.collection('connectors');

  // ── 1 + 2: bind connections to bots ───────────────────────────────────────
  const oauthConnectors = await connectors
    .find({ 'config.auth.type': 'oauth', 'config.auth.connection': { $ne: null } })
    .project({ bot: 1, 'config.auth.connection': 1 })
    .toArray();

  // connectionId -> set of botIds using it
  const byConnection = new Map();
  for (const c of oauthConnectors) {
    const key = String(c.config.auth.connection);
    if (!byConnection.has(key)) byConnection.set(key, []);
    byConnection.get(key).push(c);
  }

  let bound = 0;
  let cloned = 0;
  for (const [connId, usingConnectors] of byConnection) {
    const conn = await conns.findOne({ _id: new mongoose.Types.ObjectId(connId) });
    if (!conn) continue;
    const botIds = [...new Set(usingConnectors.map((c) => String(c.bot)))];

    for (const [i, botId] of botIds.entries()) {
      let rowId;
      if (i === 0) {
        // Reuse the original row for the first bot.
        if (!conn.bot) {
          await conns.updateOne({ _id: conn._id }, { $set: { bot: new mongoose.Types.ObjectId(botId) } });
          bound += 1;
        }
        rowId = conn._id;
      } else {
        // Same Google grant, second bot: its own row, same refresh token.
        const existing = await conns.findOne({ bot: new mongoose.Types.ObjectId(botId), googleSub: conn.googleSub });
        if (existing) {
          rowId = existing._id;
        } else {
          const { _id, ...rest } = conn;
          const r = await conns.insertOne({ ...rest, bot: new mongoose.Types.ObjectId(botId), createdAt: new Date(), updatedAt: new Date() });
          rowId = r.insertedId;
          cloned += 1;
        }
      }
      await connectors.updateMany(
        { bot: new mongoose.Types.ObjectId(botId), 'config.auth.connection': conn._id },
        { $set: { 'config.auth.connection': rowId } },
      );
    }
  }
  console.log(`connections bound to a bot: ${bound}${cloned ? `, cloned for extra bots: ${cloned}` : ''}`);

  const unbound = await conns.countDocuments({ $or: [{ bot: null }, { bot: { $exists: false } }] });
  if (unbound) console.log(`connections with no connector, left unbound (owner signs in again per bot): ${unbound}`);

  // ── 3: swap the unique index ──────────────────────────────────────────────
  const indexes = await conns.indexes();
  for (const name of ['user_1_googleSub_1', 'user_1', 'user_1_plain']) {
    if (indexes.some((i) => i.name === name)) {
      await conns.dropIndex(name);
      console.log(`dropped index ${name}`);
    }
  }
  await conns.createIndex(
    { bot: 1, googleSub: 1 },
    {
      unique: true,
      partialFilterExpression: { bot: { $type: 'objectId' }, googleSub: { $type: 'string', $gt: '' } },
      name: 'bot_1_googleSub_1',
    },
  );
  await conns.createIndex({ user: 1, bot: 1 }, { name: 'user_1_bot_1' });
  console.log('created (bot, googleSub) unique index + (user, bot) index');

  await mongoose.disconnect();
  console.log('\n✅ migration complete');
}

if (require.main === module) {
  migrate().catch((e) => { console.error('Migration failed:', e.message); process.exit(1); });
}

module.exports = { migrate };
