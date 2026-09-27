// Bot slugs become hostnames (<slug>.chat.augnovo.com): lowercase letters,
// digits and single hyphens only. Mirrors toSlug() in the dashboard.
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const toSlug = (val) => String(val || '')
  .toLowerCase()
  .replace(/\s+/g, '-')
  .replace(/[^a-z0-9-]/g, '')
  .replace(/-+/g, '-')
  .replace(/^-|-$/g, '');

// Returns the normalized slug, or throws a 400 when nothing valid is left.
const requireSlug = (val) => {
  const slug = toSlug(val);
  if (!slug || !SLUG_RE.test(slug)) {
    const err = new Error('Slug may only contain lowercase letters, numbers and hyphens.');
    err.status = 400;
    throw err;
  }
  return slug;
};

module.exports = { SLUG_RE, toSlug, requireSlug };
