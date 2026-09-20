import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { Loader2 } from 'lucide-react';

const BASE = import.meta.env.VITE_API_URL || '/api';

// True when the SPA is being served on a portal subdomain
// (acme.portal.augnovo.com, or acme.portal.localhost in dev). The client
// portal ONLY exists on these hosts — there are no path-based portal routes.
export const isPortalHost = () =>
  /\.portal\.(augnovo\.com|localhost)$/.test(window.location.hostname);

interface PortalCtx {
  token: string;
  /** Portal-relative path: to('/login') → '/login', to() → '/' */
  to: (sub?: string) => string;
}

const PortalTokenContext = createContext<PortalCtx | null>(null);

export const usePortalToken = (): PortalCtx => {
  const ctx = useContext(PortalTokenContext);
  if (!ctx) throw new Error('usePortalToken must be used inside PortalTokenGate');
  return ctx;
};

// Resolves which portal this subdomain belongs to, then provides its token
// to the portal pages (used in API paths only — never shown in the URL).
export function PortalTokenGate({ children }: { children: React.ReactNode }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['portal-resolve', window.location.hostname],
    queryFn: () =>
      axios.get(`${BASE}/portal/resolve-domain`, { params: { host: window.location.hostname } }).then((r) => r.data),
    staleTime: Infinity,
    retry: 1,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <Loader2 size={28} className="text-accent animate-spin" />
      </div>
    );
  }

  if (isError || !data?.token) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="text-center">
          <p className="text-white font-medium mb-1">Portal not found</p>
          <p className="text-muted text-sm">This portal link is invalid, inactive, or has expired.</p>
        </div>
      </div>
    );
  }

  const to = (sub = '') => sub || '/';

  return (
    <PortalTokenContext.Provider value={{ token: data.token, to }}>
      {children}
    </PortalTokenContext.Provider>
  );
}
