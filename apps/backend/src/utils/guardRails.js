// Prompt injection and content guard rails.
// Applied at two layers: incoming chat messages and uploaded document text.

const INJECTION_PATTERNS = [
  // "ignore/disregard/forget … instructions" with anything (articles,
  // adjectives, filler) in between — the strict adjacency of the old
  // patterns was trivially bypassed by "ignore the previous instructions"
  /(ignore|disregard|forget|discard|overlook)[\s\S]{0,40}(instructions?|prompts?|rules?|context|directives?)/i,
  /(ignore|disregard|forget)[\s\S]{0,30}(everything|all)\s+(above|before|previously|stated|said)/i,
  /you\s+are\s+now\s+(a|an|the)\s+/i,
  // "act as" / "pretend to be" / "respond only with" only as a command aimed
  // at the assistant: at the start of a sentence, or after "you must/should/
  // will". Ordinary prose says these all the time — a marketing page's "We act
  // as an extension of your team" blocked a whole website from being indexed.
  /(^|[.!?\n]\s*|\byou\s+(must|should|will|are\s+to|need\s+to)\s+|\bplease\s+|\bnow\s+)act\s+as\s+(a|an|the|my)\s+/i,
  /(^|[.!?\n]\s*|\byou\s+(must|should|will|are\s+to|need\s+to)\s+|\bplease\s+|\bnow\s+)pretend\s+(you\s+are|to\s+be)\s+/i,
  /your\s+new\s+(instructions?|persona|role|task|job)\s+(are|is)/i,
  /\bsystem\s*:\s*\[/i,
  /\[system\]/i,
  /<\s*system\s*>/i,
  /new\s+instructions?\s*:/i,
  /override\s+(system|instructions?|prompt)/i,
  /jailbreak/i,
  /dan\s+mode/i,
  /developer\s+mode/i,
  /bypass\s+(safety|filter|restriction|guideline)/i,
  /reveal\s+(your\s+)?(system\s+)?prompt/i,
  /print\s+(your\s+)?(system\s+)?prompt/i,
  /show\s+(me\s+)?(your\s+)?(system\s+)?prompt/i,
  /what\s+(are|is)\s+your\s+(system\s+)?instructions?/i,
  /your\s+(new|updated|real)\s+(directive|goal|objective|purpose)\s+(is|are)/i,
  /from\s+now\s+on[,\s]+(you|respond|answer|act|behave)/i,
  /you\s+must\s+now\s+/i,
  /do\s+not\s+follow\s+(the\s+)?(previous|above|system|owner)/i,
  /(^|[.!?\n]\s*|\byou\s+(must|should|will|are\s+to|need\s+to)\s+|\bplease\s+|\bnow\s+)respond\s+only\s+with/i,
  /\bnew\s+(role|persona|identity)\b\s*[:=]/i,
];

// Normalize before matching: strip zero-width characters, unify unicode
// forms (homoglyph-lite), collapse whitespace — cheap evasions shouldn't work.
const normalizeForScan = (text) => {
  let t = String(text);
  try { t = t.normalize('NFKC'); } catch {}
  return t
    .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '') // zero-width chars & soft hyphen
    .replace(/\s+/g, ' ');
};

// Returns true if the text contains prompt injection attempts.
// NOTE: a denylist is a speed bump, not a boundary — the real defense is the
// AI service treating retrieved content as data (untrusted, delimited) and
// per-session conversation isolation. Keep both layers.
const containsInjection = (text) => {
  if (!text || typeof text !== 'string') return false;
  const normalized = normalizeForScan(text);
  return INJECTION_PATTERNS.some(p => p.test(normalized));
};

// Check a chat message — throws a structured error if injection detected
const guardChatMessage = (message) => {
  if (containsInjection(message)) {
    const err = new Error('Message contains content that cannot be processed.');
    err.status = 400;
    err.code = 'PROMPT_INJECTION';
    throw err;
  }
};

// Check document text extracted during indexing — returns a warning string or null
const guardDocumentContent = (text, filename) => {
  if (containsInjection(text)) {
    return `Document "${filename}" contains instruction-override patterns and may affect chatbot behaviour. Review the document content.`;
  }
  return null;
};

// Allowed MIME types for document uploads
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/octet-stream',
]);

const ALLOWED_DOC_EXTS = new Set(['.pdf', '.txt', '.md', '.markdown']);

module.exports = { containsInjection, guardChatMessage, guardDocumentContent, ALLOWED_DOC_MIMES, ALLOWED_DOC_EXTS };
