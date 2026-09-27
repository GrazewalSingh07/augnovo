import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './keys';
import * as documentApi from '@/services/documentApi';

export function useDocuments(botId: string) {
  const query = useQuery({
    queryKey: queryKeys.documents.list(botId),
    queryFn: () => documentApi.getDocuments(botId),
    enabled: !!botId,
    refetchInterval: (query) => {
      const docs = query.state.data;
      const hasProcessing = docs?.some((d) => d.status === 'processing' || d.status === 'queued');
      return hasProcessing ? 3000 : false;
    },
  });
  return query;
}

export function useUploadDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ botId, file }: { botId: string; file: File }) =>
      documentApi.uploadDocument(botId, file),
    onSuccess: (_data, { botId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.list(botId) });
      // Uploads consume storage quota — refresh entitlements so the sidebar
      // and gates reflect the new used-MB immediately.
      queryClient.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

export function useReprocessDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ botId, docId }: { botId: string; docId: string }) =>
      documentApi.reprocessDocument(botId, docId),
    onSuccess: (_data, { botId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.list(botId) });
    },
  });
}

export function useDeleteDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ botId, docId }: { botId: string; docId: string }) =>
      documentApi.deleteDocument(botId, docId),
    onSuccess: (_data, { botId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.list(botId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}
