import api from './client';
import type { Bot } from '@/types/bot';

export const getBots = () =>
  api.get<Bot[]>('/bots').then((r) => r.data);

export const getBot = (id: string) =>
  api.get<Bot>(`/bots/${id}`).then((r) => r.data);

export const createBot = (data: { name: string; slug?: string; description?: string; projectId?: string; type?: string; customInstructions?: string; deploymentMode?: string; chatAuth?: { enabled: boolean; allowedDomains: string[] } }) =>
  api.post<Bot>('/bots', data).then((r) => r.data);

export const getChatSessions = (botId: string) =>
  api.get<{ email: string; deviceLabel: string; loggedInAt: string; expiresAt: string }[]>(`/bots/${botId}/chat-sessions`).then((r) => r.data);

export const updateBot = (id: string, data: Partial<Bot>) =>
  api.put<Bot>(`/bots/${id}`, data).then((r) => r.data);

export const deleteBot = (id: string) =>
  api.delete(`/bots/${id}`).then((r) => r.data);

export const regenerateApiKey = (id: string) =>
  api.post<{ apiKey: string }>(`/bots/${id}/regenerate-key`).then((r) => r.data);

export const cloneBot = (id: string, data: { name?: string; projectId?: string }) =>
  api.post(`/bots/${id}/clone`, data).then((r) => r.data);

export const deployBot = (id: string) =>
  api.post<Bot>(`/bots/${id}/deploy`).then((r) => r.data);

export const getTemplates = () =>
  api.get('/bots/templates').then((r) => r.data);

export const createFromTemplate = (templateId: string, data: { name: string; slug?: string; projectId?: string }) =>
  api.post(`/bots/from-template/${templateId}`, data).then((r) => r.data);
