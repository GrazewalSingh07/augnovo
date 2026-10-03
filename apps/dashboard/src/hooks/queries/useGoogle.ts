import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as googleApi from '@/services/googleApi';

const KEY = ['google', 'connection'];

export function useGoogleConnection(enabled = true) {
  return useQuery({
    queryKey: KEY,
    queryFn: googleApi.getGoogleConnection,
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
    mutationFn: googleApi.disconnectGoogle,
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
