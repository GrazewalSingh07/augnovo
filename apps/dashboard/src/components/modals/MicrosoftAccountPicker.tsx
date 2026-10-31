import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LogIn, CheckCircle2, Unlink, Plus, AlertTriangle, ShieldCheck } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useMicrosoftAccounts, useStartMicrosoftConnect, useDisconnectMicrosoft } from '@/hooks/queries/useMicrosoft';
import { useToast } from '@/components/ui/Toast';
import type { MicrosoftAccount } from '@/services/microsoftApi';

// The Microsoft accounts connected FOR ONE BOT, shared by the Excel and Word
// connector modals. Mirrors GoogleAccountPicker: pick which account a file
// belongs to, add another, or disconnect one.

export interface MicrosoftAccountSelection {
  accounts: MicrosoftAccount[];
  usable: MicrosoftAccount[];
  selected: MicrosoftAccount | null;
  accountId: string;
  setAccountId: (id: string) => void;
  adminRequired: boolean;
  adminConsentUrl: string | null;
  configured: boolean;
}

export function useMicrosoftAccountSelection(botId: string, enabled: boolean, noun: string): MicrosoftAccountSelection {
  const [accountId, setAccountId] = useState('');
  const [adminRequired, setAdminRequired] = useState(false);
  const { data } = useMicrosoftAccounts(botId, enabled);
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  // Back from Microsoft: say so, and clean the flag out of the URL.
  useEffect(() => {
    if (!enabled) return;
    const params = new URLSearchParams(location.search);
    const result = params.get('microsoft');
    if (!result) return;
    if (result === 'connected') toast(`Microsoft account connected — now choose a ${noun}`, 'success');
    else if (result === 'denied') toast('Microsoft sign-in was cancelled', 'error');
    else if (result === 'noscope') toast('Microsoft did not grant file access — connect again and accept the files permission', 'error');
    else if (result === 'adminrequired') { setAdminRequired(true); toast('Your organisation requires an administrator to approve Augnovo first — see the note below', 'error'); }
    else if (result === 'adminapproved') toast('Your administrator approved Augnovo — connect your account now', 'success');
    else toast('Could not connect your Microsoft account — please try again', 'error');
    params.delete('microsoft');
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : '' }, { replace: true });
  }, [location.search, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const accounts = data?.accounts ?? [];
  const usable = accounts.filter((a) => a.connected);
  const selected = usable.find((a) => a.id === accountId) || usable[0] || null;
  return { accounts, usable, selected, accountId, setAccountId, adminRequired, adminConsentUrl: data?.adminConsentUrl ?? null, configured: !!data?.configured };
}

interface Props {
  state: MicrosoftAccountSelection;
  botId: string;
  returnTo: string;
  noun: string;
}

export default function MicrosoftAccountPicker({ state, botId, returnTo, noun }: Props) {
  const { accounts, selected, accountId, setAccountId, adminRequired, adminConsentUrl } = state;
  const startConnect = useStartMicrosoftConnect();
  const disconnect = useDisconnectMicrosoft();
  const { toast, confirm } = useToast();

  return (
    <div className="rounded-xl border border-border bg-input-bg px-4 py-3 mb-5 flex flex-col gap-3">
      {accounts.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-muted text-xs font-medium">{accounts.length > 1 ? `Read this ${noun} with` : 'Connected for this bot'}</p>
          {accounts.map((a) => {
            const isSel = selected?.id === a.id;
            return (
              <div key={a.id || a.email} className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${isSel ? 'border-accent bg-accent/5' : 'border-border'}`}>
                <button type="button" onClick={() => a.connected && a.id && setAccountId(a.id)} disabled={!a.connected} className="flex items-center gap-2 min-w-0 text-left flex-1 disabled:cursor-default">
                  {a.connected
                    ? <CheckCircle2 size={16} className={isSel ? 'text-accent shrink-0' : 'text-green-400 shrink-0'} />
                    : <AlertTriangle size={16} className="text-amber-400 shrink-0" />}
                  <span className="min-w-0">
                    <span className="text-white text-sm block truncate">{a.email || 'Microsoft account'} <span className="text-dim text-xs">· {a.accountType === 'work' ? 'work or school' : 'personal'}</span></span>
                    {!a.connected && <span className="text-amber-300 text-xs">{a.missingScope ? 'No file access — reconnect and accept the files permission' : 'Reconnect this account'}</span>}
                  </span>
                </button>
                <button
                  onClick={async () => {
                    if (!(await confirm(`Disconnect ${a.email || 'this Microsoft account'} from this bot? Sources on this bot that use it stop working until you connect it again.`))) return;
                    await disconnect.mutateAsync({ botId, id: a.id });
                    if (accountId === a.id) setAccountId('');
                    toast('Microsoft account disconnected', 'success');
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
            ? `${noun === 'document' ? 'Documents' : 'Workbooks'} in a different Microsoft account? Connect that account to this bot as well.`
            : `Sign in with Microsoft for this bot only. The bot reads just the ${noun}s you choose, from your own OneDrive.`}
        </p>
        <Button size="sm" variant={accounts.length ? 'outline' : 'primary'} onClick={() => startConnect.mutate({ returnTo, botId })} loading={startConnect.isPending}>
          {accounts.length ? <><Plus size={14} /> Add another account</> : <><LogIn size={14} /> Connect Microsoft</>}
        </Button>
      </div>

      {adminRequired && (
        <div className="text-xs rounded-lg px-3 py-2 border border-amber-500/40 bg-amber-500/10 text-amber-200 flex flex-col gap-1.5">
          <p className="flex items-center gap-1.5"><ShieldCheck size={13} /> Your organisation only lets administrators approve new apps.</p>
          <p>Send your IT administrator this link; once they approve Augnovo, everyone in your organisation can connect their account here.</p>
          {adminConsentUrl && (
            <button type="button" onClick={() => { navigator.clipboard.writeText(adminConsentUrl).then(() => toast('Approval link copied', 'success')); }} className="self-start underline text-amber-100">
              Copy the administrator approval link
            </button>
          )}
        </div>
      )}
    </div>
  );
}
