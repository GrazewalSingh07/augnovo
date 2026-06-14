import { useQuery } from '@tanstack/react-query';
import { queryKeys } from './keys';
import { getDashboardStats } from '@/services/projectApi';

export function useDashboardStats() {
  return useQuery({
    queryKey: queryKeys.dashboard.stats(),
    queryFn: getDashboardStats,
  });
}
