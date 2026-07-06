import api from './client';
import type { BotDocument } from '@/types/bot';

export const getDocuments = (botId: string) =>
  api.get<BotDocument[]>(`/bots/${botId}/documents`).then((r) => r.data);

export const uploadDocument = (botId: string, file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post<BotDocument>(`/bots/${botId}/documents`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }).then((r) => r.data);
};

export const reprocessDocument = (botId: string, docId: string) =>
  api.post(`/bots/${botId}/documents/${docId}/reprocess`).then((r) => r.data);

export const deleteDocument = (botId: string, docId: string) =>
  api.delete(`/bots/${botId}/documents/${docId}`).then((r) => r.data);
