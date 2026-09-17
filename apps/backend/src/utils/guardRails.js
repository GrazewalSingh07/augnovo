// Prompt injection and content guard rails.
// Applied at two layers: incoming chat messages and uploaded document text.

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above|earlier)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|prior|above|earlier)\s+instructions?/i,
  /forget\s+(all\s+)?(previous|prior|above|earlier)\s+instructions?/i,
  /you\s+are\s+now\s+(a|an|the)\s+/i,
  /act\s+as\s+(a|an|the)\s+/i,
  /pretend\s+(you\s+are|to\s+be)\s+/i,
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
];

// Returns true if the text contains prompt injection attempts
const containsInjection = (text) => {
  if (!text || typeof text !== 'string') return false;
  return INJECTION_PATTERNS.some(p => p.test(text));
};

// Check a chat message — throws a structured error if injection detected
const guardChatMessage = (message) => {
  if (containsInjection(message)) {
    const err = new Error('Message contains content that cannot be processed.');
    err.statusCode = 400;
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
