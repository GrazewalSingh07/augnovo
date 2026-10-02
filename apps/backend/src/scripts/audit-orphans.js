// Read-only: find anything we are still paying for or still serving that no
// longer belongs to a live project or account — CloudFront tenants without a
// portal link, portal links without a project, client accounts with no
// projects left. Deleting a project or an account should leave none of these.
//   Run: NODE_PATH=apps/backend/node_modules:node_modules node apps/backend/src/scripts/audit-orphans.js
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const mongoose = require('mongoose');
const { Project, PortalLink, ClientAccount, PortalIssue, ClientInvite, TeamMember, Bot } = require('@augnovo/db');
const { execFileSync } = require('child_process');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const liveProjects = new Set((await Project.find({}).select('_id').lean()).map((p) => String(p._id)));
  const problems = [];

  const links = await PortalLink.find({}).select('name project customDomain').lean();
  const knownTenants = new Set();
  for (const l of links) {
    if (l.customDomain?.cfTenantId) knownTenants.add(l.customDomain.cfTenantId);
    if (!liveProjects.has(String(l.project))) {
      problems.push(`portal link "${l.name}" (${l._id}) has no project${l.customDomain?.domain ? ` — still serving ${l.customDomain.domain} on tenant ${l.customDomain.cfTenantId || '?'}` : ''}`);
    }
  }

  for (const [model, label] of [[PortalIssue, 'portal issue'], [ClientInvite, 'client invite'], [TeamMember, 'team member']]) {
    for (const row of await model.find({}).select('project').lean()) {
      if (!liveProjects.has(String(row.project))) problems.push(`${label} ${row._id} has no project`);
    }
  }
  for (const b of await Bot.find({}).select('name project').lean()) {
    if (!liveProjects.has(String(b.project))) problems.push(`bot "${b.name}" (${b._id}) has no project`);
  }
  for (const c of await ClientAccount.find({}).select('email projects').lean()) {
    if (!(c.projects || []).length) problems.push(`client account ${c.email} has no projects left`);
  }

  // CloudFront tenants cost money for as long as they exist
  try {
    // The AWS CLI, not the SDK — this script is run by hand from a laptop
    // that has `aws` configured but not necessarily the backend's node_modules.
    const out = execFileSync('aws', ['cloudfront', 'list-distribution-tenants', '--output', 'json'], { encoding: 'utf8' });
    for (const t of JSON.parse(out).DistributionTenantList || []) {
      if (!knownTenants.has(t.Id)) {
        problems.push(`CloudFront tenant ${t.Id} (${t.Domains?.[0]?.Domain || t.Name}) is not referenced by any portal link — still billable`);
      }
    }
  } catch (e) {
    problems.push(`could not list CloudFront tenants: ${e.message}`);
  }

  console.log(problems.length ? `${problems.length} orphan(s):\n` + problems.map((p) => '  ' + p).join('\n') : 'No orphans: every portal link, bot, tenant and client account belongs to a live project.');
  await mongoose.disconnect();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
