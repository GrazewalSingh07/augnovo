const { PortalLink } = require('@augnovo/db');

// Subdomains customers should never be handed (routing/brand collisions)
const RESERVED = new Set([
  'www', 'api', 'app', 'portal', 'admin', 'heimdall', 'mail', 'chat',
  'dashboard', 'internal', 'staging', 'dev', 'test', 'help', 'support',
  'billing', 'status', 'docs', 'cdn', 'assets',
]);

const slugify = (name) =>
  String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');

/**
 * Ensure a portal link has a unique subdomain, derived from the project name.
 * Project names DON'T need to be unique — collisions get "-2", "-3", … and a
 * random suffix as a last resort. Idempotent: returns the existing subdomain
 * if one is already set.
 */
const ensureSubdomain = async (link, projectName) => {
  if (link.subdomain) return link.subdomain;

  let base = slugify(projectName);
  if (!base || base.length < 2 || RESERVED.has(base)) base = `portal-${base || 'client'}`.slice(0, 40);

  let candidate = base;
  for (let i = 2; i <= 30; i += 1) {
    const taken = await PortalLink.exists({ subdomain: candidate, _id: { $ne: link._id } });
    if (!taken) break;
    candidate = `${base}-${i}`;
  }
  // Pathological collision streak — fall back to a random suffix
  if (await PortalLink.exists({ subdomain: candidate, _id: { $ne: link._id } })) {
    candidate = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  }

  link.subdomain = candidate;
  await link.save();
  return candidate;
};

const PORTAL_HOST_SUFFIX = '.portal.augnovo.com';
// An active customer domain wins over the branded subdomain everywhere a
// portal URL is handed out (emails, share links).
const portalUrlFor = (link) => {
  if (link.customDomain?.status === 'active' && link.customDomain.domain) {
    return `https://${link.customDomain.domain}`;
  }
  return link.subdomain ? `https://${link.subdomain}${PORTAL_HOST_SUFFIX}` : null;
};

module.exports = { ensureSubdomain, portalUrlFor, slugify, PORTAL_HOST_SUFFIX };
