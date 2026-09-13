// Strip HTML/script tags from user text input to prevent XSS injection
export const sanitizeText = (val: string): string =>
  val.replace(/<[^>]*>/g, '').replace(/javascript:/gi, '').replace(/on\w+=/gi, '');

export const sanitizeAndTrim = (val: string, maxLen: number): string =>
  sanitizeText(val).slice(0, maxLen);
