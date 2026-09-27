export function fmtTokens(n: number): string {
  if (!n) return '0';
  if (n >= 999_999_999) return 'Unlimited';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

// Keep in sync with apps/backend/src/utils/credits.js (1 credit = 600 tokens).
export const TOKENS_PER_CREDIT = 600;

export function fmtCredits(tokens: number): string {
  if (!tokens) return '0';
  const credits = Math.ceil(tokens / TOKENS_PER_CREDIT);
  if (credits >= 999_999) return 'Unlimited';
  if (credits >= 1_000_000) return (credits / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (credits >= 1_000) return (credits / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(credits);
}

// Takes credit count directly (not tokens)
export function fmtCreditCount(credits: number): string {
  if (!credits) return '0';
  if (credits >= 999_999) return 'Unlimited';
  if (credits >= 1_000_000) return (credits / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (credits >= 1_000) return (credits / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(credits);
}

export function fmtStorage(mb: number): string {
  if (!mb || mb >= 999_999) return 'Unlimited';
  if (mb >= 1024) return (mb / 1024) + 'GB';
  return mb + 'MB';
}

export function fmtCost(n: number): string {
  if (!n) return '£0.00';
  if (n < 0.01) return '<£0.01';
  return '£' + n.toFixed(2);
}

export function fmtDuration(seconds: number): string {
  if (!seconds) return '0s';
  if (seconds < 60) return Math.round(seconds) + 's';
  return Math.round(seconds / 60) + 'm ' + Math.round(seconds % 60) + 's';
}

export function formatTimeAgo(dateString: string): string {
  const diff = Date.now() - new Date(dateString).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  return `${days} days ago`;
}

export function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function formatCount(n: number | undefined): string {
  if (!n) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
