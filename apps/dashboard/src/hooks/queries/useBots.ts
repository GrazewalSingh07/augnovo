import api from '@/services/client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './keys';
import * as botApi from '@/services/botApi';

export function useBots() {
  return useQuery({
    queryKey: queryKeys.bots.list(),
    queryFn: botApi.getBots,
  });
}

export function useBot(id: string) {
  return useQuery({
    queryKey: queryKeys.bots.detail(id),
    queryFn: () => botApi.getBot(id),
    enabled: !!id,
  });
}

export function useCreateBot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; slug?: string; description?: string; projectId?: string; type?: string; customInstructions?: string; deploymentMode?: string; chatAuth?: { enabled: boolean; allowedDomains: string[] } }) =>
      botApi.createBot(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.bots.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.stats() });
      queryClient.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

export function useUpdateBot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<any> }) =>
      botApi.updateBot(id, data),
    onSuccess: (updatedBot, { id }) => {
      // Update cache in-place — no refetch, no scroll reset
      queryClient.setQueryData(queryKeys.bots.detail(id), updatedBot);
      queryClient.invalidateQueries({ queryKey: queryKeys.bots.list() });
    },
  });
}

export function useDeleteBot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => botApi.deleteBot(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.bots.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.stats() });
      queryClient.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

export function useRegenerateApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => botApi.regenerateApiKey(id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.bots.detail(id) });
    },
  });
}

export function useCloneBot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { name?: string; projectId?: string } }) =>
      botApi.cloneBot(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.bots.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.stats() });
      queryClient.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

export function useDeployBot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => botApi.deployBot(id),
    onSuccess: (updatedBot, id) => {
      queryClient.setQueryData(queryKeys.bots.detail(id), updatedBot);
      queryClient.invalidateQueries({ queryKey: queryKeys.bots.list() });
    },
  });
}

export function useChatSessions(botId: string) {
  return useQuery({
    queryKey: ['bots', botId, 'chat-sessions'],
    queryFn: () => botApi.getChatSessions(botId),
    enabled: !!botId,
    refetchInterval: 30_000,
  });
}

export function useTemplates() {
  return useQuery({
    queryKey: queryKeys.bots.templates(),
    queryFn: botApi.getTemplates,
  });
}

export function useCreateFromTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ templateId, data }: { templateId: string; data: { name: string; slug?: string; projectId?: string } }) =>
      botApi.createFromTemplate(templateId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.bots.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.stats() });
      queryClient.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

// Credits this bot has used in the current billing window (ungated).
export interface BotTokenUsage {
  windowStart: string; input: number; output: number; total: number; credits: number; requests: number;
}
export function useBotTokenUsage(botId: string | undefined) {
  return useQuery<BotTokenUsage>({
    queryKey: ['bot-token-usage', botId],
    queryFn: () => api.get(`/bots/${botId}/token-usage`).then((r) => r.data),
    enabled: !!botId,
    staleTime: 15_000,
  });
}
