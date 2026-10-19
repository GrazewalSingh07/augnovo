/**
 * The AI service's chat stream is plain text with two special inline markers:
 *   `[STATUS]text\n`  — loading/progress ping the widget renders as a label.
 *   `[TOKENS]{...}`   — final JSON with token usage, sent right before end.
 * Anything else is answer content.
 *
 * makeStreamProcessor returns a function that consumes raw chunks from an
 * HTTP stream. Because a marker can be split across arbitrary chunk boundaries,
 * we buffer partial data until we can safely emit whole units.
 */
const makeStreamProcessor = ({ onStatus, onContent, onTokens }) => {
  let buffer = '';

  return (chunk) => {
    buffer += chunk.toString();

    while (true) {
      const statusIdx = buffer.indexOf('[STATUS]');
      const tokensIdx = buffer.indexOf('[TOKENS]');

      // No markers left in the buffer.
      // If the buffer might still contain the *start* of an unfinished marker
      // ("[STAT" or "[TOKE"), hold back that tail so we don't emit half a token.
      if (statusIdx === -1 && tokensIdx === -1) {
        const safeEnd = Math.max(0, buffer.length - 8); // '[STATUS]' is 8 chars
        const hasPartialMarker = buffer.slice(safeEnd).includes('[');
        const flush = hasPartialMarker ? buffer.slice(0, safeEnd) : buffer;
        if (flush) onContent(flush);
        buffer = hasPartialMarker ? buffer.slice(safeEnd) : '';
        break;
      }

      // Which marker comes first?
      const useStatus =
        statusIdx !== -1 && (tokensIdx === -1 || statusIdx < tokensIdx);
      const firstIdx = useStatus ? statusIdx : tokensIdx;

      // Emit anything before the marker as content.
      if (firstIdx > 0) {
        onContent(buffer.slice(0, firstIdx));
        buffer = buffer.slice(firstIdx);
      }

      if (useStatus) {
        // `[STATUS]text\n` — wait until we have the trailing newline.
        const nl = buffer.indexOf('\n', 8);
        if (nl === -1) return; // need more data
        onStatus(buffer.slice(8, nl).trim());
        buffer = buffer.slice(nl + 1);
      } else {
        // `[TOKENS]{...}` — either `\n`-terminated (an interim report; more
        // stream follows) or JSON to the end of the stream (the final one).
        const nl = buffer.indexOf('\n', 8);
        if (nl !== -1) {
          try { onTokens(JSON.parse(buffer.slice(8, nl))); } catch { /* malformed interim line: skip it */ }
          buffer = buffer.slice(nl + 1);
          continue;
        }
        try {
          onTokens(JSON.parse(buffer.slice(8)));
        } catch { /* incomplete — will be retried on next chunk */ return; }
        buffer = '';
        return;
      }
    }
  };
};

module.exports = { makeStreamProcessor };
