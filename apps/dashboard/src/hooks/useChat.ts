import { useState } from 'react';
import type { ChatMessage } from '@/types/bot';

/**
 * Manages a chat conversation with a bot. The SSE stream we consume includes:
 *   { content: "..." } — regular answer chunks (append to the last message)
 *   { status:  "..." } — short backend-driven loading labels (shown in the
 *                        typing indicator until the first content arrives)
 *   "[DONE]"          — end-of-stream sentinel
 */
export function useChat(botId: string | undefined) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState('');
  // Fresh session per preview mount — prevents stale conversation history
  // from prior test sessions bleeding into new ones.
  const [sessionId] = useState(() => `preview_${Date.now()}`);

  const sendMessage = async (question: string) => {
    if (!question || streaming || !botId) return;
    setMessages((prev) => [...prev, { role: 'user', content: question }]);
    setStreaming(true);
    setStatus('');

    try {
      const apiBase = import.meta.env.VITE_API_URL || '/api';
      const res = await fetch(`${apiBase}/bots/${botId}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('augnovo-auth') ? JSON.parse(localStorage.getItem('augnovo-auth')!).state?.token : ''}`,
        },
        body: JSON.stringify({ question, sessionId }),
      });

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let fullText = '';
      setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6);
          if (data === '[DONE]') break;
          try {
            const parsed = JSON.parse(data);
            if (parsed.status) {
              setStatus(parsed.status);
            }
            if (parsed.content) {
              // First real content — clear the loading label
              if (status) setStatus('');
              fullText += parsed.content;
              setMessages((prev) => {
                const updated = [...prev];
                updated[updated.length - 1] = { role: 'assistant', content: fullText };
                return updated;
              });
            } else if (Array.isArray(parsed.sources)) {
              // Sent only for PWA bots, right before [DONE]: what the answer drew on
              setMessages((prev) => {
                const updated = [...prev];
                const last = updated[updated.length - 1];
                if (last?.role === 'assistant') updated[updated.length - 1] = { ...last, sources: parsed.sources };
                return updated;
              });
            } else if (parsed.error && !fullText) {
              setMessages((prev) => {
                const updated = [...prev];
                updated[updated.length - 1] = { role: 'assistant', content: 'Failed to get response. Make sure documents are uploaded.' };
                return updated;
              });
            }
          } catch {}
        }
      }
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', content: 'Failed to get response. Make sure documents are uploaded.' }]);
    } finally {
      setStreaming(false);
      setStatus('');
    }
  };

  const clearMessages = () => setMessages([]);

  return { messages, streaming, status, sendMessage, clearMessages };
}
