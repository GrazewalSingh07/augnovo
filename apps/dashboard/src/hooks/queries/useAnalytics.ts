import { useQuery, keepPreviousData } from '@tanstack/react-query';
import api from '@/services/client';

type Period = '7d' | '14d' | '30d' | '90d';

function daysToPeriod(days: number): Period {
  if (days <= 7) return '7d';
  if (days <= 14) return '14d';
  if (days <= 30) return '30d';
  return '90d';
}

// Overview, breakdown, feedback, top-questions — read from BotAnalyticsSnapshot (single doc read)
export function useBotAnalyticsOverview(botId: string, days: number = 30) {
  const period = daysToPeriod(days);
  return useQuery({
    queryKey: ['analytics', 'bot', botId, 'overview', period],
    queryFn: () => api.get(`/analytics/bots/${botId}/overview?period=${period}`).then(r => r.data),
    enabled: !!botId,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}

// Time-series — reads from DailyAnalytics (flat find, no aggregation)
export function useBotUsageOverTime(botId: string, days: number = 30) {
  return useQuery({
    queryKey: ['analytics', 'bot', botId, 'usage-over-time', days],
    queryFn: () => api.get(`/analytics/bots/${botId}/usage-over-time?days=${days}`).then(r => r.data),
    enabled: !!botId,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}

export function useBotSessionsBreakdown(botId: string, days: number = 30) {
  const period = daysToPeriod(days);
  return useQuery({
    queryKey: ['analytics', 'bot', botId, 'sessions-breakdown', period],
    queryFn: () => api.get(`/analytics/bots/${botId}/sessions-breakdown?period=${period}`).then(r => r.data),
    enabled: !!botId,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}

export function useBotFeedbackStats(botId: string, days: number = 30) {
  const period = daysToPeriod(days);
  return useQuery({
    queryKey: ['analytics', 'bot', botId, 'feedback-stats', period],
    queryFn: () => api.get(`/analytics/bots/${botId}/feedback-stats?period=${period}&days=${days}`).then(r => r.data),
    enabled: !!botId,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}

export function useBotTopQuestions(botId: string, days: number = 30) {
  const period = daysToPeriod(days);
  return useQuery({
    queryKey: ['analytics', 'bot', botId, 'top-questions', period],
    queryFn: () => api.get(`/analytics/bots/${botId}/top-questions?period=${period}`).then(r => r.data),
    enabled: !!botId,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}

export function useProjectAnalyticsOverview(projectId: string, days: number = 30) {
  const period = daysToPeriod(days);
  return useQuery({
    queryKey: ['analytics', 'project', projectId, 'overview', period],
    queryFn: () => api.get(`/analytics/projects/${projectId}/overview?period=${period}`).then(r => r.data),
    enabled: !!projectId,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}

export function useProjectUsageOverTime(projectId: string, days: number = 30) {
  return useQuery({
    queryKey: ['analytics', 'project', projectId, 'usage-over-time', days],
    queryFn: () => api.get(`/analytics/projects/${projectId}/usage-over-time?days=${days}`).then(r => r.data),
    enabled: !!projectId,
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}
