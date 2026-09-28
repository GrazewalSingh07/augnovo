/**
 * Removes MongoDB operator keys ($gt, $regex, …) and dotted keys from
 * req.body / req.query / req.params, recursively. Without this, a JSON body
 * like {"inviteToken": {"$gt": ""}} reaches Mongoose as a query operator and
 * matches any document instead of a specific token. Applied globally so no
 * handler has to remember the typeof check.
 */
const clean = (value, depth = 0) => {
  if (depth > 20 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k.startsWith('$') || k.includes('.')) continue;
    out[k] = clean(v, depth + 1);
  }
  return out;
};

const sanitizeInput = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') req.body = clean(req.body);
  if (req.query && typeof req.query === 'object') {
    const q = clean(req.query);
    // req.query is a getter in Express 5 — assign what we can
    try { req.query = q; } catch { Object.keys(req.query).forEach((k) => { if (!(k in q)) delete req.query[k]; }); }
  }
  if (req.params && typeof req.params === 'object') req.params = clean(req.params);
  next();
};

module.exports = { sanitizeInput, clean };
