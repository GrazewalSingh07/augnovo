/**
 * Input validation for request bodies. Every user-editable string that is
 * stored, shown to another person, emailed, or fed to the model goes through
 * one of these. Failures are 400s with a message the UI can show verbatim.
 *
 *   const { str, email, url, hexColor, hostname, int, oneOf } = require('../utils/validate');
 *   const name = str(body.name, 'Name', { max: 80, required: true });
 *
 * Strings are trimmed, control characters (except tab/newline for
 * multi-line fields) are stripped, and NFKC-normalised so look-alike
 * Unicode can't dodge length or pattern checks. Nothing here HTML-escapes:
 * React escapes on render and email templates use escapeHtml().
 */
const bad = (message) => Object.assign(new Error(message), { status: 400 });

// Strip C0/C1 control chars, zero-width and bidi-override code points.
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;

const str = (value, label, { max = 200, min = 0, required = false, multiline = false, pattern = null, patternMessage = null } = {}) => {
  if (value === undefined || value === null) {
    if (required) throw bad(`${label} is required`);
    return undefined;
  }
  if (typeof value !== 'string') {
    if (typeof value === 'number' || typeof value === 'boolean') value = String(value);
    else throw bad(`${label} must be text`);
  }
  let v = value.normalize('NFKC').replace(CONTROL_RE, '');
  if (!multiline) v = v.replace(/[\r\n\t]+/g, ' ');
  v = v.trim();
  if (required && !v) throw bad(`${label} is required`);
  if (v.length < min) throw bad(`${label} must be at least ${min} characters`);
  if (v.length > max) throw bad(`${label} must be ${max} characters or fewer`);
  if (pattern && v && !pattern.test(v)) throw bad(patternMessage || `${label} is not valid`);
  return v;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const email = (value, label = 'Email', { required = false, max = 100 } = {}) => {
  const v = str(value, label, { max, required });
  if (v === undefined) return undefined;
  if (!v) return v;
  const normalized = v.replace(/\.+$/, '').toLowerCase();
  if (!EMAIL_RE.test(normalized) || /[^\x21-\x7e]/.test(normalized)) throw bad(`${label} must be a valid email address`);
  return normalized;
};

// http(s) only — never javascript:, data: or protocol-relative.
const url = (value, label = 'URL', { required = false, max = 500 } = {}) => {
  const v = str(value, label, { max, required });
  if (v === undefined) return undefined;
  if (!v) return v;
  let parsed;
  try { parsed = new URL(v); } catch { throw bad(`${label} must be a valid web address (https://…)`); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw bad(`${label} must start with http:// or https://`);
  return parsed.toString();
};

const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const hexColor = (value, label = 'Colour', { required = false } = {}) => {
  const v = str(value, label, { max: 9, required });
  if (v === undefined) return undefined;
  if (!v) return v;
  if (!HEX_RE.test(v)) throw bad(`${label} must be a hex colour like #635EF2`);
  return v.toLowerCase();
};

// A bare hostname (no scheme, path or port), RFC-1123 shape, max 253 chars.
const HOST_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const hostname = (value, label = 'Domain', { required = false } = {}) => {
  let v = str(value, label, { max: 300, required });
  if (v === undefined) return undefined;
  if (!v) return v;
  v = v.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '').replace(/^www\./, '');
  if (!HOST_RE.test(v)) throw bad(`${label} must be a valid domain like portal.yourcompany.com`);
  return v;
};

const PHONE_RE = /^\+?\d{7,14}$/;
const phone = (value, label = 'Phone', { required = false } = {}) => {
  const v = str(value, label, { max: 30, required });
  if (v === undefined) return undefined;
  if (!v) return v;
  const digits = v.replace(/[\s\-().]/g, '');
  if (!PHONE_RE.test(digits)) throw bad(`${label} must be 7 to 14 digits`);
  return v;
};

const int = (value, label, { min = -Infinity, max = Infinity, required = false } = {}) => {
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(`${label} is required`);
    return undefined;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw bad(`${label} must be a number`);
  const i = Math.floor(n);
  if (i < min) throw bad(`${label} must be at least ${min}`);
  if (i > max) throw bad(`${label} must be ${max} or less`);
  return i;
};

const oneOf = (value, label, allowed, { required = false } = {}) => {
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(`${label} is required`);
    return undefined;
  }
  if (!allowed.includes(value)) throw bad(`${label} must be one of: ${allowed.join(', ')}`);
  return value;
};

const bool = (value) => (value === undefined ? undefined : value === true || value === 'true');

// Array of short strings: cap count and each entry.
const strArray = (value, label, { maxItems = 20, maxLen = 60, itemFn = null } = {}) => {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw bad(`${label} must be a list`);
  if (value.length > maxItems) throw bad(`${label} can have at most ${maxItems} entries`);
  const out = [];
  for (const item of value) {
    const v = itemFn ? itemFn(item) : str(item, label, { max: maxLen });
    if (v) out.push(v);
  }
  return out;
};

// A link that may point inside the app ("/billing?scrollToPlans=1") or out
// to the web. Relative paths must start with a single "/" so "//evil.com"
// (protocol-relative, goes off-site) is refused.
const link = (value, label = 'Link', { required = false, max = 500 } = {}) => {
  const v = str(value, label, { max, required });
  if (v === undefined || !v) return v;
  if (v.startsWith('/') && !v.startsWith('//')) return v;
  return url(v, label, { max });
};

// An image reference: an https URL, or the picture itself as a data: URI
// (that is what the avatar/icon uploader stores). Anything else — including
// javascript: and non-image data URIs — is refused.
const DATA_IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i;
const imageRef = (value, label = 'Image', { required = false, maxBytes = 500000 } = {}) => {
  if (value === undefined || value === null) {
    if (required) throw bad(`${label} is required`);
    return undefined;
  }
  const v = String(value).trim();
  if (!v) return v;
  if (v.startsWith('data:')) {
    if (!DATA_IMAGE_RE.test(v)) throw bad(`${label} must be a PNG, JPEG, WebP or GIF image`);
    if (v.length > maxBytes) throw bad(`${label} is too large — use a smaller image (max ${Math.round((maxBytes * 3) / 4 / 1024)} KB)`);
    return v;
  }
  return url(v, label, { max: 2000 });
};

module.exports = { bad, str, email, url, link, imageRef, hexColor, hostname, phone, int, oneOf, bool, strArray, EMAIL_RE, HOST_RE };
