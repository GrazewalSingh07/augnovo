import { createContext, useContext } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { Loader2 } from 'lucide-react';

const BASE = import.meta.env.VITE_API_URL || '/api';

// True when the SPA is being served on a portal subdomain
// (acme.portal.augnovo.com, or acme.portal.localhost in dev). The portal then
// lives at the domain ROOT (/login, /join, /) with no token in the URL.
export const isPortalHost = () =>
  /\.portal\.(augnovo\.com|localhost)$/.test(window.location.hostname);

interface PortalCtx {
  token: string;
  /** Build a portal path that works in both modes: to('/login') → '/login' on
   *  a subdomain, '/portal/<token>/login' on the path-based route. */
  to: (sub?: string) => string;
}

const PortalTokenContext = createContext<PortalCtx | null>(null);

export const usePortalToken = (): PortalCtx => {
  const ctx = useContext(PortalTokenContext);
  if (!ctx) throw new Error('usePortalToken must be used inside PortalTokenGate');
  return ctx;
};

// Resolves the portal token — from the URL param (path mode) or by asking the
// backend which portal this subdomain belongs to (host mode).
export function PortalTokenGate({ children }: { children: React.ReactNode }) {
  const params = useParams<{ token?: string }>();
  const hostMode = !params.token && isPortalHost();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['portal-resolve', window.location.hostname],
    queryFn: () =>
      axios.get(`${BASE}/portal/resolve-domain`, { params: { host: window.location.hostname } }).then((r) => r.data),
    enabled: hostMode,
    staleTime: Infinity,
    retry: 1,
  });

  const token = params.token || data?.token;

  if (hostMode && isLoading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <Loader2 size={28} className="text-accent animate-spin" />
      </div>
    );
  }

  if (!token || (hostMode && isError)) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="text-center">
          <p className="text-white font-medium mb-1">Portal not found</p>
          <p className="text-muted text-sm">This portal link is invalid, inactive, or has expired.</p>
        </div>
      </div>
    );
  }

  const to = (sub = '') => {
    const base = params.token ? `/portal/${token}` : '';
    return `${base}${sub}` || '/';
  };

  return (
    <PortalTokenContext.Provider value={{ token, to }}>
      {children}
    </PortalTokenContext.Provider>
  );
}
