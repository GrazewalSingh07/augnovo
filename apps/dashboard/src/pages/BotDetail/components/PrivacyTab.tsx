import { useState } from 'react';
import { Shield, Search, Download, Trash2, AlertTriangle } from 'lucide-react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import api from '@/services/client';

interface LookupResult {
  counts: { leads: number; sessions: number; messages: number };
  sample: {
    leads: Array<{ sessionId: string; fields: Record<string, string>; createdAt: string }>;
    sessions: Array<{ sessionId: string; messageCount: number; createdAt: string }>;
  };
}

export default function PrivacyTab({ botId }: { botId: string }) {
  const [email, setEmail] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [result, setResult] = useState<LookupResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { toast, confirm } = useToast();

  const hasIdentifier = email.trim() || sessionId.trim();

  const doLookup = async () => {
    if (!hasIdentifier) return;
    setLoading(true);
    setResult(null);
    try {
      const params = new URLSearchParams();
      if (email.trim()) params.set('email', email.trim());
      if (sessionId.trim()) params.set('sessionId', sessionId.trim());
      const { data } = await api.get<LookupResult>(`/bots/${botId}/gdpr/lookup?${params}`);
      setResult(data);
    } catch (e: any) {
      toast(e.response?.data?.message || 'Lookup failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const doExport = async () => {
    if (!hasIdentifier) return;
    setExporting(true);
    try {
      const res = await api.post(
        `/bots/${botId}/gdpr/export`,
        { email: email.trim() || undefined, sessionId: sessionId.trim() || undefined },
        { responseType: 'blob' },
      );
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gdpr-${(email.trim() || sessionId.trim()).replace(/\W+/g, '_')}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Export downloaded.', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  const doDelete = async () => {
    if (!hasIdentifier || !result) return;
    const label = email.trim() ? `all data linked to ${email.trim()}` : `session ${sessionId.trim()}`;
    const ok = await confirm(
      `Permanently delete ${label}? This will remove ${result.counts.leads} lead(s), ${result.counts.sessions} session(s) and ${result.counts.messages} message(s). This cannot be undone.`,
    );
    if (!ok) return;
    setDeleting(true);
    try {
      const { data } = await api.delete(`/bots/${botId}/gdpr`, {
        data: { email: email.trim() || undefined, sessionId: sessionId.trim() || undefined, confirm: 'DELETE' },
      });
      toast(
        `Deleted ${data.deleted.messages} messages, ${data.deleted.leads} leads, ${data.deleted.sessions} sessions.`,
        'success',
      );
      setResult(null);
      setEmail('');
      setSessionId('');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Delete failed', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <div className="flex items-start gap-3 mb-6">
        <div className="w-10 h-10 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0">
          <Shield size={18} className="text-accent" />
        </div>
        <div>
          <h2 className="text-white text-lg font-bold">Data & Privacy</h2>
          <p className="text-muted text-sm mt-1">
            Look up and act on visitor data — for GDPR / CCPA requests. Enter an email a visitor used or a session ID, then
            preview, export, or delete. Deletions are permanent.
          </p>
        </div>
      </div>

      {/* Identifiers */}
      <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-muted text-xs font-medium block mb-1.5">Visitor email</label>
            <Input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="visitor@example.com"
              onKeyDown={(e) => e.key === 'Enter' && doLookup()}
            />
          </div>
          <div>
            <label className="text-muted text-xs font-medium block mb-1.5">Session ID (optional)</label>
            <Input
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              placeholder="s_1234… or v_5678…"
              onKeyDown={(e) => e.key === 'Enter' && doLookup()}
            />
          </div>
        </div>
        <div className="flex justify-end">
          <Button onClick={doLookup} loading={loading} disabled={!hasIdentifier}>
            <Search size={14} /> Search
          </Button>
        </div>
      </div>

      {/* Result */}
      {result && (
        <div className="mt-4 bg-card border border-border rounded-2xl p-5">
          <div className="grid grid-cols-3 gap-2 md:gap-3 mb-4">
            <StatCard label="Leads" value={result.counts.leads} />
            <StatCard label="Sessions" value={result.counts.sessions} />
            <StatCard label="Messages" value={result.counts.messages} />
          </div>

          {result.counts.leads === 0 && result.counts.sessions === 0 && (
            <p className="text-muted text-sm italic">No records found for this identifier.</p>
          )}

          {(result.sample.leads.length > 0 || result.sample.sessions.length > 0) && (
            <div className="text-xs text-muted mb-4">
              <p className="text-white font-medium mb-2">Sample matches:</p>
              {result.sample.leads.map((l, i) => (
                <div key={i} className="mb-1">
                  · Lead in session <code className="text-accent">{l.sessionId}</code> · fields: {Object.keys(l.fields || {}).join(', ') || 'none'}
                </div>
              ))}
              {result.sample.sessions.map((s, i) => (
                <div key={i} className="mb-1">
                  · Session <code className="text-accent">{s.sessionId}</code> · {s.messageCount} messages
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 pt-4 border-t border-border">
            <Button variant="outline" onClick={doExport} loading={exporting} disabled={!result.counts.leads && !result.counts.sessions}>
              <Download size={14} /> Export as JSON
            </Button>
            <button
              onClick={doDelete}
              disabled={deleting || (!result.counts.leads && !result.counts.sessions)}
              className="ml-auto inline-flex items-center gap-1.5 text-red-400 hover:text-red-300 border border-red-500/40 hover:bg-red-500/10 px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Trash2 size={14} /> Delete all matching data
            </button>
          </div>

          <div className="mt-4 flex items-start gap-2 text-yellow-400/80 text-xs">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            <p>
              Deletion removes leads, sessions, and messages from this bot only. Aggregated analytics counters
              retain the counts (no PII), so historical charts don't shift retroactively.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-input-bg border border-border rounded-xl px-4 py-3">
      <p className="text-muted text-[10px] font-semibold uppercase tracking-wide">{label}</p>
      <p className="text-white text-2xl font-bold mt-1">{value}</p>
    </div>
  );
}
