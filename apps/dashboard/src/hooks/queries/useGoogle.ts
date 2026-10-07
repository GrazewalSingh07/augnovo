import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as googleApi from '@/services/googleApi';

const KEY = ['google', 'connection'];
const ACCOUNTS_KEY = ['google', 'accounts'];

export function useGoogleConnection(enabled = true) {
  return useQuery({
    queryKey: KEY,
    queryFn: googleApi.getGoogleConnection,
    enabled,
    staleTime: 60 * 1000,
  });
}

/** Every Google account the customer has connected — a sheet binds to one. */
export function useGoogleAccounts(enabled = true) {
  return useQuery({
    queryKey: ACCOUNTS_KEY,
    queryFn: googleApi.getGoogleAccounts,
    enabled,
    staleTime: 60 * 1000,
  });
}

/** Sends the browser to Google; the callback brings it back to `returnTo`. */
export function useStartGoogleConnect() {
  return useMutation({
    mutationFn: (returnTo: string) => googleApi.startGoogleConnect(returnTo),
    onSuccess: (url) => { window.location.href = url; },
  });
}

export function useDisconnectGoogle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id?: string | null) => googleApi.disconnectGoogle(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ACCOUNTS_KEY });
    },
  });
}
