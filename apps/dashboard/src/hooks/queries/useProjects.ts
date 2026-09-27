import api from '@/services/client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './keys';
import * as projectApi from '@/services/projectApi';
import type { CreateProjectPayload, UpdateProjectPayload } from '@/types/project';

export function useProjects() {
  return useQuery({
    queryKey: queryKeys.projects.list(),
    queryFn: projectApi.getProjects,
  });
}

export function useProject(id: string) {
  return useQuery({
    queryKey: queryKeys.projects.detail(id),
    queryFn: () => projectApi.getProject(id),
    enabled: !!id,
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateProjectPayload) => projectApi.createProject(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.stats() });
      queryClient.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateProjectPayload }) =>
      projectApi.updateProject(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => projectApi.deleteProject(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.bots.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.stats() });
      queryClient.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

export function useProjectBots(projectId: string) {
  return useQuery({
    queryKey: queryKeys.projects.bots(projectId),
    queryFn: () => projectApi.getProjectBots(projectId),
    enabled: !!projectId,
  });
}

export function useSetProjectDomain() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, domain }: { id: string; domain: string }) => projectApi.setProjectDomain(id, domain),
    onSuccess: (_data, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.list() });
    },
  });
}

export function useRemoveProjectDomain() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => projectApi.removeProjectDomain(id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.list() });
    },
  });
}

// Credits this project has used in the current billing window — from the
// ungated usage endpoint (the analytics API is plan-gated and lags).
export interface ProjectTokenUsage {
  windowStart: string;
  month: { input: number; output: number; total: number; credits: number; requests: number };
  perBot: { _id: string; total: number; credits: number; requests: number; botName?: string }[];
}
export function useProjectTokenUsage(projectId: string | undefined) {
  return useQuery<ProjectTokenUsage>({
    queryKey: ['project-token-usage', projectId],
    queryFn: () => api.get(`/projects/${projectId}/token-usage`).then((r) => r.data),
    enabled: !!projectId,
    staleTime: 15_000,
  });
}
