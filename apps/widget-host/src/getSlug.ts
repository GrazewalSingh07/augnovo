/**
 * Resolves bot slug from subdomain.
 *
 * Production: botslug.chat.augnovo.com → "botslug"
 * Custom domain: support.company.com → full hostname used as slug
 * Dev fallback: localhost:3002?slug=botslug → "botslug"
 */
export function getSlug(): string | null {
  const hostname = window.location.hostname;

  // Dev: use ?slug= query param
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return new URLSearchParams(window.location.search).get('slug');
  }

  // Production: extract subdomain from *.chat.augnovo.com
  const baseDomain = import.meta.env.VITE_BASE_DOMAIN || 'chat.augnovo.com';
  if (hostname.endsWith(baseDomain) && hostname !== baseDomain) {
    return hostname.slice(0, -(baseDomain.length + 1)); // "botslug.chat.augnovo.com" → "botslug"
  }

  // Custom domain: the full hostname is the slug lookup
  if (hostname !== baseDomain) {
    return hostname;
  }

  return null;
}
