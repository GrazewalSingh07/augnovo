import api from './client';
import type { Bot } from '@/types/bot';

export const getBots = () =>
  api.get<Bot[]>('/bots').then((r) => r.data);

export const getBot = (id: string) =>
  api.get<Bot>(`/bots/${id}`).then((r) => r.data);

export const createBot = (data: { name: string; description?: string; projectId?: string; type?: string; customInstructions?: string }) =>
  api.post<Bot>('/bots', data).then((r) => r.data);

export const updateBot = (id: string, data: Partial<Bot>) =>
  api.put<Bot>(`/bots/${id}`, data).then((r) => r.data);

export const deleteBot = (id: string) =>
  api.delete(`/bots/${id}`).then((r) => r.data);

export const regenerateApiKey = (id: string) =>
  api.post<{ apiKey: string }>(`/bots/${id}/regenerate-key`).then((r) => r.data);
