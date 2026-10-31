import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as microsoftApi from '@/services/microsoftApi';

const ACCOUNTS_KEY = (botId: string) => ['microsoft', 'accounts', botId];
const FILES_KEY = (botId: string, kind: string, connectionId: string | null) => ['microsoft', 'files', botId, kind, connectionId || 'default'];

/** The Microsoft accounts connected for THIS bot. */
export function useMicrosoftAccounts(botId: string, enabled = true) {
  return useQuery({
    queryKey: ACCOUNTS_KEY(botId),
    queryFn: () => microsoftApi.getMicrosoftAccounts(botId),
    enabled: enabled && !!botId,
    staleTime: 60 * 1000,
  });
}

export function useStartMicrosoftConnect() {
  return useMutation({
    mutationFn: ({ returnTo, botId }: { returnTo: string; botId: string }) => microsoftApi.startMicrosoftConnect(returnTo, botId),
    onSuccess: (url) => { window.location.href = url; },
  });
}

export function useDisconnectMicrosoft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ botId, id }: { botId: string; id?: string | null }) => microsoftApi.disconnectMicrosoft(botId, id),
    onSuccess: (_d, { botId }) => {
      qc.invalidateQueries({ queryKey: ACCOUNTS_KEY(botId) });
      qc.invalidateQueries({ queryKey: ['microsoft', 'files', botId] });
    },
  });
}

/** Recent files of one kind in a connected account — refetched when the account changes. */
export function useMicrosoftFiles(botId: string, kind: 'excel' | 'word', connectionId: string | null, enabled = true) {
  return useQuery({
    queryKey: FILES_KEY(botId, kind, connectionId),
    queryFn: () => microsoftApi.listMicrosoftFiles(botId, kind, connectionId),
    enabled: enabled && !!botId && !!connectionId,
    staleTime: 30 * 1000,
    retry: false,
  });
}
