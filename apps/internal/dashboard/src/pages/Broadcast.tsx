import { useState, useEffect } from 'react';
import { Send, Users, Eye } from 'lucide-react';
import api from '@/services/api';

type Audience = 'all' | 'paid' | 'free';

const AUDIENCE_LABELS: Record<Audience, string> = {
  all:  'All users',
  paid: 'Paid users only',
  free: 'Free users only',
};

export default function Broadcast() {
  const [audience, setAudience] = useState<Audience>('all');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [recipientCount, setRecipientCount] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ sent: number; failed: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Fetch recipient count whenever audience changes
  useEffect(() => {
    setRecipientCount(null);
    api.get(`/broadcast/preview-count?audience=${audience}`)
      .then(r => setRecipientCount(r.data.count))
      .catch(() => {});
  }, [audience]);

  const send = async () => {
    setConfirmOpen(false);
    setSending(true);
    setError('');
    setResult(null);
    try {
      const { data } = await api.post('/broadcast', { subject: subject.trim(), body: body.trim(), audience });
      setResult(data);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Failed to send broadcast');
    } finally {
      setSending(false);
    }
  };

  const previewHtml = body
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

  return (
    <div className="max-w-3xl">
      <div className="mb-6">
        <h1 className="text-white text-2xl font-bold">Broadcast Email</h1>
        <p className="text-gray-400 text-sm mt-1">Send an announcement to your users. Use **bold** for bold text.</p>
      </div>

      {result ? (
        <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-6 text-center">
          <p className="text-green-400 text-lg font-semibold mb-1">Broadcast sent!</p>
          <p className="text-gray-300 text-sm">
            {result.sent} of {result.total} emails delivered
            {result.failed > 0 && <span className="text-yellow-400"> · {result.failed} failed</span>}
          </p>
          <button
            onClick={() => { setResult(null); setSubject(''); setBody(''); }}
            className="mt-4 px-4 py-2 bg-white/10 hover:bg-white/20 text-white text-sm rounded-lg transition-colors"
          >
            Send another
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Audience */}
          <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
            <label className="text-white text-sm font-medium block mb-3">Recipients</label>
            <div className="flex gap-2">
              {(Object.keys(AUDIENCE_LABELS) as Audience[]).map(a => (
                <button
                  key={a}
                  onClick={() => setAudience(a)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    audience === a
                      ? 'bg-indigo-600/20 border-indigo-500 text-indigo-400'
                      : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
                  }`}
                >
                  {AUDIENCE_LABELS[a]}
                </button>
              ))}
            </div>
            {recipientCount !== null && (
              <p className="text-gray-400 text-xs mt-2 flex items-center gap-1.5">
                <Users size={12} />
                {recipientCount} recipient{recipientCount !== 1 ? 's' : ''}
              </p>
            )}
          </div>

          {/* Subject */}
          <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
            <label className="text-white text-sm font-medium block mb-2">Subject</label>
            <input maxLength={150}
              value={subject}
              onChange={e => setSubject(e.target.value)}
              placeholder="e.g. Exciting new features just dropped 🚀"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-2.5 text-white text-sm outline-none focus:border-indigo-500 placeholder:text-gray-600"
            />
          </div>

          {/* Body */}
          <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
            <div className="flex items-center justify-between mb-2">
              <label className="text-white text-sm font-medium">Message</label>
              <button
                onClick={() => setPreview(v => !v)}
                className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition-colors"
              >
                <Eye size={12} /> {preview ? 'Edit' : 'Preview'}
              </button>
            </div>
            {preview ? (
              <div
                className="min-h-[200px] bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-sm text-gray-300 leading-relaxed"
                dangerouslySetInnerHTML={{ __html: previewHtml || '<span style="opacity:0.4">Nothing to preview yet…</span>' }}
              />
            ) : (
              <textarea maxLength={5000}
                value={body}
                onChange={e => setBody(e.target.value)}
                rows={10}
                placeholder={`Hi there,\n\nWe just launched something big — here's what's new:\n\n**Feature 1** — description here\n**Feature 2** — description here\n\nHead over to your dashboard to check it out.\n\nThe Augnovo Team`}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white text-sm outline-none focus:border-indigo-500 resize-none placeholder:text-gray-600 font-mono leading-relaxed"
              />
            )}
            <p className="text-gray-600 text-xs mt-1.5">Use **text** for bold. Line breaks are preserved.</p>
          </div>

          {error && (
            <p className="text-red-400 text-sm">{error}</p>
          )}

          <div className="flex justify-end">
            <button
              onClick={() => setConfirmOpen(true)}
              disabled={!subject.trim() || !body.trim() || sending || recipientCount === 0}
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition-colors"
            >
              <Send size={14} />
              {sending ? 'Sending…' : `Send to ${recipientCount ?? '…'} users`}
            </button>
          </div>
        </div>
      )}

      {/* Confirm modal */}
      {confirmOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setConfirmOpen(false)}>
          <div className="bg-[#111122] border border-white/10 rounded-xl p-6 max-w-sm w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-white font-semibold mb-2">Send broadcast?</h3>
            <p className="text-gray-400 text-sm mb-1">Subject: <span className="text-white">{subject}</span></p>
            <p className="text-gray-400 text-sm mb-4">
              This will send to <strong className="text-white">{recipientCount} {AUDIENCE_LABELS[audience].toLowerCase()}</strong>. This cannot be undone.
            </p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setConfirmOpen(false)} className="px-4 py-2 text-sm text-gray-400 hover:text-white transition-colors">Cancel</button>
              <button onClick={send} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-lg transition-colors">
                Yes, send it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
