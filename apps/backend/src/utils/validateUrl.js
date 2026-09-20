// Validates a URL is safe to crawl — blocks SSRF vectors.
// Blocks: private/reserved IP ranges (v4 and v6, including bracketed and
// IPv4-mapped forms), localhost variants, cloud metadata endpoints, and
// hostnames that RESOLVE to any of the above. Non-http(s) schemes rejected.
//
// Residual risk (documented): DNS rebinding between this check and the
// crawler's fetch, and redirects followed by the crawler — mitigated by
// running the crawler with no access to internal networks.

const dns = require('dns').promises;
const net = require('net');

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '0.0.0.0',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

const isPrivateV4 = (ip) => {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true; // malformed → treat as unsafe
  const [a, b] = parts;
  return (
    a === 0 ||                       // "this network"
    a === 10 ||
    a === 127 ||                     // loopback
    (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64/10
    (a === 169 && b === 254) ||      // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||        // 192.0.0/24 special
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) // benchmarking
  );
};

const isPrivateIp = (rawIp) => {
  const ip = rawIp.toLowerCase();
  if (net.isIPv4(ip)) return isPrivateV4(ip);
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (/^f[cd]/.test(ip)) return true;           // ULA fc00::/7
    if (/^fe[89ab]/.test(ip)) return true;        // link-local fe80::/10
    const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); // IPv4-mapped
    if (mapped) return isPrivateV4(mapped[1]);
    return false;
  }
  return true; // not a recognizable IP literal → unsafe
};

const validateCrawlUrl = async (rawUrl) => {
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

  // WHATWG keeps IPv6 literals bracketed — strip for checks
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  const blockedErr = () => {
    const err = new Error('URL points to a private, reserved, or blocked host');
    err.statusCode = 400;
    return err;
  };

  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith('.localhost')) throw blockedErr();

  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw blockedErr();
    return parsed.href;
  }

  // Hostname: resolve and verify EVERY address is public — a public name
  // with an A record pointing at 169.254.169.254 must not pass.
  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    const err = new Error('Could not resolve host');
    err.statusCode = 400;
    throw err;
  }
  if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) throw blockedErr();

  return parsed.href;
};

module.exports = { validateCrawlUrl, isPrivateIp };
