// Validates a URL is safe to crawl — blocks SSRF vectors.
// Blocks: private IP ranges, localhost, cloud metadata endpoints, non-http schemes.

const BLOCKED_HOSTNAMES = new Set(['localhost', '0.0.0.0']);

const PRIVATE_IP_RE = [
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./, // link-local / cloud metadata (AWS 169.254.169.254)
  /^::1$/,
  /^fd[0-9a-f]{2}:/i, // ULA IPv6
  /^fc00:/i,
];

const validateCrawlUrl = (rawUrl) => {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    const err = new Error('Invalid URL');
    err.statusCode = 400;
    throw err;
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    const err = new Error('Only http and https URLs are allowed');
    err.statusCode = 400;
    throw err;
  }

  const host = parsed.hostname.toLowerCase();

  if (BLOCKED_HOSTNAMES.has(host)) {
    const err = new Error('URL points to a blocked host');
    err.statusCode = 400;
    throw err;
  }

  if (PRIVATE_IP_RE.some(re => re.test(host))) {
    const err = new Error('URL points to a private or reserved IP range');
    err.statusCode = 400;
    throw err;
  }

  return parsed.href;
};

module.exports = { validateCrawlUrl };
