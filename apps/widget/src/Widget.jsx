import React, { useState, useRef, useEffect } from 'react';

const styles = `
  #augnovo-widget-root * { box-sizing: border-box; font-family: Inter, sans-serif; }
  .aug-btn { all: unset; cursor: pointer; }
  .aug-launcher { position: fixed; bottom: 24px; right: 24px; width: 56px; height: 56px; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 24px rgba(0,0,0,0.3); transition: transform 0.2s; z-index: 9998; }
  .aug-launcher:hover { transform: scale(1.05); }
  .aug-window { position: fixed; bottom: 96px; right: 24px; width: 360px; height: 520px; border-radius: 16px; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 8px 40px rgba(0,0,0,0.4); z-index: 9999; transition: opacity 0.2s, transform 0.2s; }
  .aug-window.hidden { opacity: 0; pointer-events: none; transform: translateY(10px); }
  .aug-header { padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; }
  .aug-messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
  .aug-messages::-webkit-scrollbar { width: 4px; }
  .aug-messages::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 2px; }
  .aug-msg { display: flex; gap: 8px; }
  .aug-msg.user { flex-direction: row-reverse; }
  .aug-bubble { max-width: 80%; padding: 10px 14px; border-radius: 16px; font-size: 13px; line-height: 1.5; }
  .aug-input-area { padding: 12px; display: flex; gap: 8px; flex-shrink: 0; border-top: 1px solid rgba(255,255,255,0.08); }
  .aug-input { flex: 1; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; padding: 8px 12px; font-size: 13px; outline: none; color: inherit; }
  .aug-send { width: 36px; height: 36px; border-radius: 10px; display: flex; align-items: center; justify-content: center; cursor: pointer; border: none; transition: opacity 0.15s; }
  .aug-send:disabled { opacity: 0.4; cursor: default; }
  .aug-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,0.5); animation: aug-blink 1s infinite; }
  .aug-dot:nth-child(2) { animation-delay: 0.2s; }
  .aug-dot:nth-child(3) { animation-delay: 0.4s; }
  @keyframes aug-blink { 0%,80%,100% { opacity: 0.2; } 40% { opacity: 1; } }
`;

export default function Widget({ botId, apiKey, apiUrl }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [theme, setTheme] = useState({ primaryColor: '#6366F1', secondaryColor: '#1A1A2E', textColor: '#FFFFFF', botName: 'Assistant', welcomeMessage: 'Hi! How can I help you?' });
  const bottomRef = useRef();

  useEffect(() => {
    fetch(`${apiUrl}/api/widget/${botId}/config?apiKey=${apiKey}`)
      .then(r => r.json())
      .then(d => { if (d.theme) setTheme(t => ({ ...t, ...d.theme })); })
      .catch(() => {});
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const send = async () => {
    const q = input.trim();
    if (!q || streaming) return;
    setInput('');
    setMessages(m => [...m, { role: 'user', content: q }, { role: 'assistant', content: '' }]);
    setStreaming(true);

    try {
      const res = await fetch(`${apiUrl}/api/widget/${botId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, apiKey, history: messages.slice(-8) }),
      });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const line of decoder.decode(value).split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6);
          if (data === '[DONE]') break;
          try {
            const { content } = JSON.parse(data);
            if (content) setMessages(m => { const c = [...m]; c[c.length - 1] = { ...c[c.length - 1], content: c[c.length - 1].content + content }; return c; });
          } catch {}
        }
      }
    } catch {
      setMessages(m => { const c = [...m]; c[c.length - 1] = { ...c[c.length - 1], content: 'Something went wrong. Please try again.' }; return c; });
    } finally {
      setStreaming(false);
    }
  };

  const bg = theme.secondaryColor;
  const primary = theme.primaryColor;
  const text = theme.textColor;

  return (
    <>
      <style>{styles}</style>

      <button className="aug-btn aug-launcher" style={{ background: primary }} onClick={() => setOpen(o => !o)}>
        {open
          ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={text} strokeWidth="2.5"><path d="M18 6L6 18M6 6l12 12" /></svg>
          : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={text} strokeWidth="2"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" /></svg>
        }
      </button>

      <div className={`aug-window ${open ? '' : 'hidden'}`} style={{ background: bg, color: text }}>
        <div className="aug-header" style={{ background: primary }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#4ade80' }} />
            <span style={{ fontWeight: 600, fontSize: 14 }}>{theme.botName}</span>
          </div>
          <button className="aug-btn" onClick={() => setOpen(false)} style={{ opacity: 0.8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={text} strokeWidth="2.5"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="aug-messages">
          {messages.length === 0 && (
            <div style={{ textAlign: 'center', opacity: 0.5, fontSize: 13, marginTop: 24 }}>{theme.welcomeMessage}</div>
          )}
          {messages.map((msg, i) => (
            <div key={i} className={`aug-msg ${msg.role}`}>
              <div className="aug-bubble" style={msg.role === 'user' ? { background: primary, color: text, borderBottomRightRadius: 4 } : { background: 'rgba(255,255,255,0.07)', borderBottomLeftRadius: 4 }}>
                {msg.content || (msg.role === 'assistant' && streaming && i === messages.length - 1
                  ? <span style={{ display: 'flex', gap: 4 }}><span className="aug-dot" /><span className="aug-dot" /><span className="aug-dot" /></span>
                  : null)}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        <div className="aug-input-area">
          <input
            className="aug-input"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && send()}
            placeholder="Type a message…"
          />
          <button className="aug-send" style={{ background: primary }} onClick={send} disabled={!input.trim() || streaming}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={text} strokeWidth="2.5"><path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z" /></svg>
          </button>
        </div>
      </div>
    </>
  );
}
