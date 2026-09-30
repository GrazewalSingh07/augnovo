// Read-only: does any REAL stored value violate a limit or format rule the
// app enforces? Run this BEFORE shipping any new validation — a rule that
// rejects data already in the database takes a feature down (it took the
// customer bots offline once already).
// Run: NODE_PATH=apps/backend/node_modules:node_modules node apps/backend/src/scripts/audit-constraints.js
// Does any REAL production value violate a limit/rule I added? Read-only.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const mongoose = require('mongoose');
const db = require('@augnovo/db');
const V = require('../utils/validate');

const bad = [];
const note = (model, id, field, why, sample) =>
  bad.push(`${model} ${String(id).slice(-6)} .${field}: ${why}${sample !== undefined ? ` — ${JSON.stringify(String(sample).slice(0, 70))}` : ''}`);

const len = (model, id, field, val, max) => {
  if (typeof val === 'string' && val.length > max) note(model, id, field, `length ${val.length} > ${max}`, val);
};
const rule = (model, id, field, val, fn) => {
  if (val === undefined || val === null || val === '') return;
  try { fn(val); } catch (e) { note(model, id, field, e.message, val); }
};

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);

  for (const p of await db.Project.find({}).lean()) {
    len('Project', p._id, 'name', p.name, 80);
    len('Project', p._id, 'clientName', p.clientName, 80);
    len('Project', p._id, 'contactName', p.contactName, 80);
    len('Project', p._id, 'description', p.description, 500);
    len('Project', p._id, 'industry', p.industry, 60);
    len('Project', p._id, 'brief', p.brief, 2000);
    rule('Project', p._id, 'contactEmail', p.contactEmail, (v) => V.email(v, 'Contact email'));
    rule('Project', p._id, 'website', p.website, (v) => V.url(v, 'Website'));
    rule('Project', p._id, 'logoUrl', p.logoUrl, (v) => V.url(v, 'Logo URL'));
  }

  for (const u of await db.User.find({}).lean()) {
    len('User', u._id, 'name', u.name, 80);
    len('User', u._id, 'orgName', u.orgName, 80);
    len('User', u._id, 'orgDescription', u.orgDescription, 300);
    rule('User', u._id, 'phone', u.phone, (v) => V.phone(v, 'Phone'));
    rule('User', u._id, 'orgWebsite', u.orgWebsite, (v) => V.url(v, 'Website'));
    rule('User', u._id, 'orgLogo', u.orgLogo, (v) => V.imageRef(v, 'Logo'));
    rule('User', u._id, 'orgAccentColor', u.orgAccentColor, (v) => V.hexColor(v, 'Accent'));
    rule('User', u._id, 'accountType', u.accountType, (v) => V.oneOf(v, 'Account type', ['individual', 'organisation']));
    rule('User', u._id, 'email', u.email, (v) => V.email(v, 'Email'));
  }

  for (const b of await db.Bot.find({}).lean()) {
    len('Bot', b._id, 'name', b.name, 60);
    len('Bot', b._id, 'description', b.description, 300);
    len('Bot', b._id, 'customInstructions', b.customInstructions, 2000);
    rule('Bot', b._id, 'supportEmail', b.supportEmail, (v) => V.email(v, 'Support email'));
    rule('Bot', b._id, 'deploymentMode', b.deploymentMode, (v) => V.oneOf(v, 'Mode', ['embed', 'pwa']));
    for (const key of ['theme', 'publishedTheme']) {
      const t = b[key]; if (!t) continue;
      len('Bot', b._id, `${key}.botName`, t.botName, 40);
      len('Bot', b._id, `${key}.welcomeMessage`, t.welcomeMessage, 300);
      len('Bot', b._id, `${key}.pwaName`, t.pwaName, 40);
      rule('Bot', b._id, `${key}.avatarUrl`, t.avatarUrl, (v) => V.imageRef(v, 'Avatar'));
      rule('Bot', b._id, `${key}.position`, t.position, (v) => V.oneOf(v, 'Position', ['bottom-right', 'bottom-left', 'top-right', 'top-left']));
      for (const c of ['primaryColor', 'backgroundColor', 'textColor', 'userBubbleColor', 'botBubbleColor', 'headerColor', 'accentColor']) {
        rule('Bot', b._id, `${key}.${c}`, t[c], (v) => V.hexColor(v, c));
      }
    }
    for (const key of ['leadCapture', 'publishedLeadCapture']) {
      const lc = b[key]; if (!lc) continue;
      len('Bot', b._id, `${key}.title`, lc.title, 120);
      if (Array.isArray(lc.fields)) {
        if (lc.fields.length > 10) note('Bot', b._id, `${key}.fields`, `${lc.fields.length} fields > 10`);
        lc.fields.forEach((f, i) => {
          len('Bot', b._id, `${key}.fields[${i}].label`, f.label, 60);
          len('Bot', b._id, `${key}.fields[${i}].placeholder`, f.placeholder, 80);
          rule('Bot', b._id, `${key}.fields[${i}].key`, f.key, (v) => V.str(v, 'key', { max: 40, pattern: /^[a-z0-9_]+$/ }));
          rule('Bot', b._id, `${key}.fields[${i}].type`, f.type, (v) => V.oneOf(v, 'type', ['text', 'email', 'tel', 'textarea', 'select', 'checkbox', 'number', 'date']));
          if (Array.isArray(f.options) && f.options.length > 20) note('Bot', b._id, `${key}.fields[${i}].options`, `${f.options.length} > 20`);
        });
      }
    }
    for (const d of b.allowedDomains || []) rule('Bot', b._id, 'allowedDomains', d.domain, (v) => V.hostname(v, 'Domain'));
    for (const d of b.chatAuth?.allowedDomains || []) rule('Bot', b._id, 'chatAuth.allowedDomains', d, (v) => V.hostname(v, 'Domain'));
  }

  for (const i of await db.PortalIssue.find({}).lean()) {
    len('PortalIssue', i._id, 'title', i.title, 150);
    len('PortalIssue', i._id, 'description', i.description, 2000);
    len('PortalIssue', i._id, 'raisedByName', i.raisedByName, 120);
    len('PortalIssue', i._id, 'botName', i.botName, 60);
    rule('PortalIssue', i._id, 'status', i.status, (v) => V.oneOf(v, 'Status', ['open', 'in_progress', 'resolved']));
    rule('PortalIssue', i._id, 'priority', i.priority, (v) => V.oneOf(v, 'Priority', ['low', 'medium', 'high']));
  }
  for (const l of await db.PortalLink.find({}).lean()) {
    len('PortalLink', l._id, 'name', l.name, 80);
    rule('PortalLink', l._id, 'customDomain.domain', l.customDomain?.domain, (v) => V.hostname(v, 'Domain'));
  }
  for (const c of await db.ClientAccount.find({}).lean()) {
    len('ClientAccount', c._id, 'name', c.name, 80);
    rule('ClientAccount', c._id, 'email', c.email, (v) => V.email(v, 'Email'));
  }
  for (const s of await db.Session.find({ tags: { $exists: true, $ne: [] } }).lean()) {
    if ((s.tags || []).length > 20) note('Session', s._id, 'tags', `${s.tags.length} > 20`);
    for (const t of s.tags || []) len('Session', s._id, 'tag', t, 30);
  }
  const longMsg = await db.Message.countDocuments({ $expr: { $gt: [{ $strLenCP: { $ifNull: ['$content', ''] } }, 20000] } });
  if (longMsg) note('Message', '-', 'content', `${longMsg} message(s) longer than 20000`);
  for (const o of await db.Offer.find({}).lean()) {
    len('Offer', o._id, 'title', o.title, 120);
    len('Offer', o._id, 'description', o.description, 300);
    len('Offer', o._id, 'ctaText', o.ctaText, 40);
    rule('Offer', o._id, 'ctaUrl', o.ctaUrl, (v) => V.link(v, 'Button link'));
  }
  for (const c of await db.Coupon.find({}).lean()) len('Coupon', c._id, 'description', c.description, 200);
  for (const c of await db.Connector.find({}).lean()) {
    len('Connector', c._id, 'name', c.name, 60);
    len('Connector', c._id, 'description', c.description, 300);
  }

  console.log(bad.length ? `${bad.length} production value(s) violate a rule I added:\n` + bad.map((b) => '  ' + b).join('\n') : 'No production value violates any rule added in the validation pass.');
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
