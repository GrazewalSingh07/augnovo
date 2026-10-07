import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as googleApi from '@/services/googleApi';

// Google accounts are connected per bot, so every key carries the bot.
const KEY = (botId: string) => ['google', 'connection', botId];
const ACCOUNTS_KEY = (botId: string) => ['google', 'accounts', botId];

export function useGoogleConnection(botId: string, enabled = true) {
  return useQuery({
    queryKey: KEY(botId),
    queryFn: () => googleApi.getGoogleConnection(botId),
    enabled: enabled && !!botId,
    staleTime: 60 * 1000,
  });
}

/** The Google accounts connected for THIS bot. */
export function useGoogleAccounts(botId: string, enabled = true) {
  return useQuery({
    queryKey: ACCOUNTS_KEY(botId),
    queryFn: () => googleApi.getGoogleAccounts(botId),
    enabled: enabled && !!botId,
    staleTime: 60 * 1000,
  });
}

/** Sends the browser to Google; the callback brings it back to `returnTo`. */
export function useStartGoogleConnect() {
  return useMutation({
    mutationFn: ({ returnTo, botId }: { returnTo: string; botId: string }) =>
      googleApi.startGoogleConnect(returnTo, botId),
    onSuccess: (url) => { window.location.href = url; },
  });
}

export function useDisconnectGoogle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ botId, id }: { botId: string; id?: string | null }) => googleApi.disconnectGoogle(botId, id),
    onSuccess: (_d, { botId }) => {
      qc.invalidateQueries({ queryKey: KEY(botId) });
      qc.invalidateQueries({ queryKey: ACCOUNTS_KEY(botId) });
    },
  });
}
