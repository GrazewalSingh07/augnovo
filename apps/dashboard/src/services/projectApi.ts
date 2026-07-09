import api from './client';
import type { Project, DashboardStats, CreateProjectPayload, UpdateProjectPayload } from '@/types/project';
import type { Bot } from '@/types/bot';

export const getDashboardStats = () =>
  api.get<DashboardStats>('/projects/stats').then((r) => r.data);

export const getProjects = () =>
  api.get<Project[]>('/projects').then((r) => r.data);

export const getProject = (id: string) =>
  api.get<Project>(`/projects/${id}`).then((r) => r.data);

export const createProject = (data: CreateProjectPayload) =>
  api.post<Project>('/projects', data).then((r) => r.data);

export const updateProject = (id: string, data: UpdateProjectPayload) =>
  api.put<Project>(`/projects/${id}`, data).then((r) => r.data);

export const deleteProject = (id: string) =>
  api.delete(`/projects/${id}`).then((r) => r.data);

export const getProjectBots = (projectId: string) =>
  api.get<Bot[]>(`/projects/${projectId}/bots`).then((r) => r.data);

export const setProjectDomain = (id: string, domain: string) =>
  api.post<Project>(`/projects/${id}/domain`, { domain }).then((r) => r.data);

export const removeProjectDomain = (id: string) =>
  api.delete<Project>(`/projects/${id}/domain`).then((r) => r.data);
