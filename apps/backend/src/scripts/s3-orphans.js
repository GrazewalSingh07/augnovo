// Manual maintenance script — not scheduled anywhere. See the run command in the summary below.
// S3 orphan scan. DRY RUN unless run with --delete.
// An object is referenced if its key (or its public URL) appears anywhere in
// any MongoDB document — every collection is scanned as text, so any field
// (Document.s3Key, fileUrl, bot avatars, project logos, template icons…)
// keeps its object alive.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const mongoose = require('mongoose');
const { S3Client, ListObjectsV2Command, DeleteObjectsCommand } = require('@aws-sdk/client-s3');

const BUCKET = process.env.AWS_S3_BUCKET || 'augnovo-uploads';
const REGION = process.env.AWS_REGION || 'eu-north-1';
const DELETE = process.argv.includes('--delete');
const s3 = new S3Client({ region: REGION, credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY } });

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);

  // 1. Every key in the bucket
  const objects = [];
  let token;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, ContinuationToken: token }));
    for (const o of page.Contents || []) objects.push({ key: o.Key, size: o.Size || 0, at: o.LastModified });
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);

  // 2. All DB content as text — an object is alive if its full key (keys can
  //    be nested, e.g. bots/<botId>/<uuid>.pdf) appears anywhere in it.
  const chunks = [];
  const collections = await mongoose.connection.db.listCollections().toArray();
  for (const c of collections) {
    const cursor = mongoose.connection.db.collection(c.name).find({});
    for await (const doc of cursor) chunks.push(JSON.stringify(doc));
  }
  const allText = chunks.join('\n');

  // 3. Diff
  const orphans = objects.filter((o) => !allText.includes(o.key));
  const bytes = (arr) => arr.reduce((n, o) => n + o.size, 0);
  const mb = (n) => (n / (1024 * 1024)).toFixed(1) + ' MB';
  const byFolder = {};
  for (const o of orphans) { const f = o.key.split('/')[0]; byFolder[f] = byFolder[f] || { n: 0, bytes: 0 }; byFolder[f].n++; byFolder[f].bytes += o.size; }

  console.log(`bucket ${BUCKET} (${REGION}): ${objects.length} objects, ${mb(bytes(objects))}`);
  console.log(`referenced in DB: ${objects.length - orphans.length} objects · orphans: ${orphans.length} objects, ${mb(bytes(orphans))}`);
  for (const [f, v] of Object.entries(byFolder)) console.log(`  ${f}/: ${v.n} orphans, ${mb(v.bytes)}`);
  const recent = orphans.filter((o) => Date.now() - new Date(o.at).getTime() < 60 * 60 * 1000);
  if (recent.length) console.log(`  (${recent.length} orphans are <1h old — kept: an upload may still be in flight)`);

  if (!DELETE) { console.log('\nDRY RUN — re-run with --delete to remove the orphans (objects <1h old are kept).'); process.exit(0); }

  const victims = orphans.filter((o) => !recent.includes(o));
  let deleted = 0;
  for (let i = 0; i < victims.length; i += 1000) {
    const chunk = victims.slice(i, i + 1000);
    await s3.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: chunk.map((o) => ({ Key: o.key })), Quiet: true } }));
    deleted += chunk.length;
  }
  console.log(`deleted ${deleted} orphan objects, ${mb(bytes(victims))} freed`);
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
