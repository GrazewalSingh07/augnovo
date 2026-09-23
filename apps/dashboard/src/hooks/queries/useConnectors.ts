import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './keys';
import * as connectorApi from '@/services/connectorApi';
import type { CreateConnectorInput } from '@/services/connectorApi';

export function useConnectors(botId: string) {
  return useQuery({
    queryKey: queryKeys.connectors.list(botId),
    queryFn: () => connectorApi.getConnectors(botId),
    enabled: !!botId,
  });
}

export function useConnectorMeta(botId: string) {
  return useQuery({
    queryKey: queryKeys.connectors.meta(botId),
    queryFn: () => connectorApi.getConnectorMeta(botId),
    enabled: !!botId,
    staleTime: 5 * 60 * 1000,
  });
}

export function useCreateConnector() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ botId, data }: { botId: string; data: CreateConnectorInput }) =>
      connectorApi.createConnector(botId, data),
    onSuccess: (_data, { botId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.connectors.list(botId) });
    },
  });
}

export function useTestConnector() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ botId, connectorId }: { botId: string; connectorId: string }) =>
      connectorApi.testConnector(botId, connectorId),
    onSettled: (_data, _err, { botId }) => {
      // Status/lastError update on both success and failure
      queryClient.invalidateQueries({ queryKey: queryKeys.connectors.list(botId) });
    },
  });
}

export function useDeleteConnector() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ botId, connectorId }: { botId: string; connectorId: string }) =>
      connectorApi.deleteConnector(botId, connectorId),
    onSuccess: (_data, { botId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.connectors.list(botId) });
    },
  });
}
