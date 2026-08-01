import { AxiosError } from 'axios';

const STATUS_FALLBACKS: Record<number, string> = {
  400: 'Invalid request.',
  401: 'Session expired. Please log in again.',
  403: "You don't have permission for this action.",
  404: 'Not found.',
  409: 'Conflict — this already exists.',
  413: 'File or request is too large.',
  429: 'Too many requests. Please wait a moment.',
  500: 'Server error. Please try again.',
  502: 'Server is starting up. Try again in a moment.',
  503: 'Service unavailable. Try again shortly.',
};

/**
 * Extract a user-facing message from any thrown API/JS error. Always prefers
 * the server's `{ message: "..." }` body, falls back to status-code copy,
 * then network diagnostics, then the raw error message.
 */
export function getApiErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (isAxiosError(err)) {
    const serverMessage = err.response?.data?.message;
    if (typeof serverMessage === 'string' && serverMessage.trim()) return serverMessage;

    if (!err.response) {
      if (err.code === 'ECONNABORTED') return 'Request timed out. Check your connection.';
      return 'Cannot reach server. Check your connection.';
    }
    return STATUS_FALLBACKS[err.response.status] || fallback;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function isAxiosError(err: unknown): err is AxiosError<{ message?: string }> {
  return !!err && typeof err === 'object' && (err as { isAxiosError?: boolean }).isAxiosError === true;
}
