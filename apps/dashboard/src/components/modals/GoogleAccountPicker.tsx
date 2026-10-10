import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LogIn, CheckCircle2, Unlink, Plus, AlertTriangle } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useGoogleAccounts, useStartGoogleConnect, useDisconnectGoogle } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import type { GoogleAccount } from '@/services/googleApi';

// The Google accounts connected FOR ONE BOT, shared by the Sheets and Docs
// connector modals: pick which account a file belongs to, add another, or
// disconnect one. Accounts on other bots are never listed — they belong to
// other clients.

export interface GoogleAccountSelection {
  accounts: GoogleAccount[];
  usable: GoogleAccount[];
  selected: GoogleAccount | null;
  accountId: string;
  setAccountId: (id: string) => void;
  scopeMissed: boolean;
  setScopeMissed: (v: boolean) => void;
}

/** State for the picker. `noun` is what the user is about to pick ("sheet" / "doc"), for the toasts. */
export function useGoogleAccountSelection(botId: string, enabled: boolean, noun: string): GoogleAccountSelection {
  const [accountId, setAccountId] = useState('');
  const [scopeMissed, setScopeMissed] = useState(false);
  const { data } = useGoogleAccounts(botId, enabled);
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  // Back from Google: say so, and clean the flag out of the URL.
  useEffect(() => {
    if (!enabled) return;
    const params = new URLSearchParams(location.search);
    const result = params.get('google');
    if (!result) return;
    if (result === 'connected') toast(`Google account connected — now choose a ${noun}`, 'success');
    else if (result === 'denied') toast('Google sign-in was cancelled', 'error');
    else if (result === 'noscope') { setScopeMissed(true); toast('Google did not give file access — see the note below', 'error'); }
    else toast('Could not connect your Google account — please try again', 'error');
    params.delete('google');
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : '' }, { replace: true });
  }, [location.search, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const accounts = data?.accounts ?? [];
  const usable = accounts.filter((a) => a.connected);
  const selected = usable.find((a) => a.id === accountId) || usable[0] || null;
  return { accounts, usable, selected, accountId, setAccountId, scopeMissed, setScopeMissed };
}

interface Props {
  state: GoogleAccountSelection;
  botId: string;
  /** Dashboard path Google returns to after sign-in */
  returnTo: string;
  noun: string;
}

export default function GoogleAccountPicker({ state, botId, returnTo, noun }: Props) {
  const { accounts, selected, accountId, setAccountId, scopeMissed } = state;
  const startConnect = useStartGoogleConnect();
  const disconnect = useDisconnectGoogle();
  const { toast, confirm } = useToast();

  return (
    <div className="rounded-xl border border-border bg-input-bg px-4 py-3 mb-5 flex flex-col gap-3">
      {accounts.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-muted text-xs font-medium">
            {accounts.length > 1 ? `Read this ${noun} with` : 'Connected for this bot'}
          </p>
          {accounts.map((a) => {
            const isSel = selected?.id === a.id;
            return (
              <div
                key={a.id || a.email}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${isSel ? 'border-accent bg-accent/5' : 'border-border'}`}
              >
                <button
                  type="button"
                  onClick={() => a.connected && a.id && setAccountId(a.id)}
                  disabled={!a.connected}
                  className="flex items-center gap-2 min-w-0 text-left flex-1 disabled:cursor-default"
                >
                  {a.connected
                    ? <CheckCircle2 size={16} className={isSel ? 'text-accent shrink-0' : 'text-green-400 shrink-0'} />
                    : <AlertTriangle size={16} className="text-amber-400 shrink-0" />}
                  <span className="min-w-0">
                    <span className="text-white text-sm block truncate">{a.email || 'Google account'}</span>
                    {!a.connected && (
                      <span className="text-amber-300 text-xs">
                        {a.missingScope ? 'No file access — reconnect and tick the Drive files box' : 'Reconnect this account'}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  onClick={async () => {
                    if (!(await confirm(`Disconnect ${a.email || 'this Google account'} from this bot? Sources on this bot that use it stop working until you connect it again. Other bots are unaffected.`))) return;
                    await disconnect.mutateAsync({ botId, id: a.id });
                    if (accountId === a.id) setAccountId('');
                    toast('Google account disconnected', 'success');
                  }}
                  disabled={disconnect.isPending}
                  className="text-dim hover:text-red-300 text-xs inline-flex items-center gap-1 shrink-0"
                >
                  <Unlink size={12} /> Disconnect
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-dim text-xs min-w-0">
          {accounts.length
            ? `${noun === 'doc' ? 'Docs' : 'Sheets'} from a different Google account? Connect that account to this bot as well.`
            : `Sign in for this bot only. You pick the ${noun} in Google's own dialog, and nothing else in your Drive is visible to us.`}
        </p>
        <Button size="sm" variant={accounts.length ? 'outline' : 'primary'} onClick={() => startConnect.mutate({ returnTo, botId })} loading={startConnect.isPending}>
          {accounts.length ? <><Plus size={14} /> Add another account</> : <><LogIn size={14} /> Connect Google</>}
        </Button>
      </div>

      {(scopeMissed || accounts.some((a) => a.missingScope)) && (
        <p className="text-xs rounded-lg px-3 py-2 border border-amber-500/40 bg-amber-500/10 text-amber-200">
          On Google's permission screen, tick the box <span className="text-white">“See, edit, create and delete only the specific Google Drive files that you use with this app”</span>. Google leaves it unticked by default, and without it no file can be read.
        </p>
      )}
    </div>
  );
}
