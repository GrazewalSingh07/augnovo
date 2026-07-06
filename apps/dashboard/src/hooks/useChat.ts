import { useState } from 'react';
import type { ChatMessage } from '@/types/bot';

export function useChat(botId: string | undefined) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);

  const sendMessage = async (question: string) => {
    if (!question || streaming || !botId) return;
    setMessages((prev) => [...prev, { role: 'user', content: question }]);
    setStreaming(true);

    try {
      const apiBase = import.meta.env.VITE_API_URL || '/api';
      const res = await fetch(`${apiBase}/bots/${botId}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('augnovo-auth') ? JSON.parse(localStorage.getItem('augnovo-auth')!).state?.token : ''}`,
        },
        body: JSON.stringify({ question, sessionId: 'preview', history: messages.slice(-4) }),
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
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') break;
            try {
              const parsed = JSON.parse(data);
              if (parsed.content) {
                fullText += parsed.content;
                setMessages((prev) => {
                  const updated = [...prev];
                  updated[updated.length - 1] = { role: 'assistant', content: fullText };
                  return updated;
                });
              }
            } catch {}
          }
        }
      }
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', content: 'Failed to get response. Make sure documents are uploaded.' }]);
    } finally {
      setStreaming(false);
    }
  };

  const clearMessages = () => setMessages([]);

  return { messages, streaming, sendMessage, clearMessages };
}
