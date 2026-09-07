import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/authStore';
import { queryKeys } from './keys';
import api from '@/services/client';
import type { Entitlements } from '@/types/entitlements';
import type { User } from '@/types/auth';

interface MeResponse extends User {
  entitlements?: Entitlements;
}

export function useMe() {
  const token = useAuthStore((s) => s.token);
  const setUser = useAuthStore((s) => s.setUser);

  const query = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => api.get<MeResponse>('/auth/me').then((r) => r.data),
    enabled: !!token,
    staleTime: 10_000,
  });

  // Sync user into Zustand (needed for components reading s.user directly)
  useEffect(() => {
    if (!query.data) return;
    const { entitlements: _ent, ...user } = query.data;
    if (user?.id && typeof setUser === 'function') setUser(user as User);
  }, [query.data, setUser]);

  return query;
}

/**
 * Imperative helper for use inside mutations' onSuccess — invalidates the
 * /auth/me query so entitlements refresh right after a create/delete.
 */
export function useInvalidateMe() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: queryKeys.me() });
}
