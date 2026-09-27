import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import api from '@/services/client';
import Logo from '@/components/ui/Logo';

const EMAIL_MISMATCH = 'This invite was sent to';

type State = 'loading' | 'ready' | 'accepted' | 'error';

export default function InviteAccept() {
  const { token } = useParams<{ token: string }>();
  const { token: authToken } = useAuthStore();
  const navigate = useNavigate();
  const [state, setState] = useState<State>('loading');
  const [error, setError] = useState('');
  const [projectName, setProjectName] = useState('');

  useEffect(() => {
    if (!token) { setError('Invalid invite link.'); setState('error'); return; }

    // Fetch invite details to show the project name
    api.get(`/team/invites`)
      .then(r => {
        const match = r.data.find((inv: any) => inv.token === token);
        if (match) setProjectName(match.project?.name || '');
        setState('ready');
      })
      .catch(() => setState('ready')); // still show accept button even if fetch fails
  }, [token]);

  const accept = async () => {
    setState('loading');
    try {
      await api.post(`/team/invites/${token}/accept`);
      setState('accepted');
      setTimeout(() => navigate('/'), 2000);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Failed to accept invite. It may have expired.');
      setState('error');
    }
  };

  const decline = async () => {
    try { await api.post(`/team/invites/${token}/decline`); } catch {}
    navigate('/');
  };

  if (!authToken) {
    // Not logged in — redirect to login with return URL
    navigate(`/login?redirect=/invites/${token}`);
    return null;
  }

  return (
    <div className="min-h-screen bg-main-bg flex flex-col items-center justify-center px-4">
      <div className="mb-8"><Logo size="lg" /></div>

      <div className="bg-card border border-border rounded-2xl p-8 w-full max-w-sm text-center">
        {state === 'loading' && (
          <div className="flex items-center justify-center py-6">
            <div className="w-8 h-8 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
          </div>
        )}

        {state === 'ready' && (
          <>
            <div className="w-14 h-14 rounded-full bg-accent/10 flex items-center justify-center mx-auto mb-4">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
              </svg>
            </div>
            <h1 className="text-white text-xl font-bold mb-2">Team invitation</h1>
            {projectName && (
              <p className="text-muted text-sm mb-6">
                You've been invited to join <strong className="text-white">{projectName}</strong>.
              </p>
            )}
            <div className="space-y-3">
              <button
                onClick={accept}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white text-sm font-semibold transition-colors"
              >
                Accept invitation
              </button>
              <button
                onClick={decline}
                className="w-full py-2 text-muted hover:text-white text-sm transition-colors"
              >
                Decline
              </button>
            </div>
          </>
        )}

        {state === 'accepted' && (
          <>
            <div className="w-14 h-14 rounded-full bg-green-500/10 flex items-center justify-center mx-auto mb-4">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </div>
            <h1 className="text-white text-xl font-bold mb-2">You're in!</h1>
            <p className="text-muted text-sm">Redirecting to your dashboard…</p>
          </>
        )}

        {state === 'error' && (
          <>
            <div className="w-14 h-14 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/>
              </svg>
            </div>
            <h1 className="text-white text-xl font-bold mb-2">Invite unavailable</h1>
            <p className="text-red-400 text-sm mb-5">{error || 'This invite link is invalid or has expired.'}</p>
            {error.startsWith(EMAIL_MISMATCH) && (
              <button
                onClick={() => { useAuthStore.getState().logout(); navigate(`/login?redirect=/invites/${token}`); }}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white text-sm font-semibold transition-colors mb-3"
              >
                Log out &amp; sign in with correct account
              </button>
            )}
            <button
              onClick={() => navigate('/')}
              className="text-accent text-sm hover:underline"
            >
              Go to dashboard
            </button>
          </>
        )}
      </div>
    </div>
  );
}
