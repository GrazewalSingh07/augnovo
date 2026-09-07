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

/**
 * Fetch /auth/me and mirror the result into the Zustand auth store so any
 * component (Sidebar, gates, upgrade modal) reads the same source of truth.
 *
 * Any mutation that changes usage counts (create/delete bot, project, doc)
 * should call `queryClient.invalidateQueries({ queryKey: queryKeys.me() })`
 * on success — that refetches this, updates the store, and re-renders gates.
 */
export function useMe() {
  const token = useAuthStore((s) => s.token);
  const setUser = useAuthStore((s) => s.setUser);
  const setEntitlements = useAuthStore((s) => s.setEntitlements);

  const query = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => api.get<MeResponse>('/auth/me').then((r) => r.data),
    enabled: !!token,
    staleTime: 10_000,
  });

  useEffect(() => {
    if (!query.data) return;
    const { entitlements, ...user } = query.data;
    // Defensive — if the store hasn't fully hydrated its actions yet (rare
    // race during persist rehydration), just skip this pass; the next tick's
    // effect run will succeed.
    if (user?.id && typeof setUser === 'function') setUser(user as User);
    // Always call setEntitlements when data arrives — even if entitlements is null,
    // so stale persisted data gets cleared rather than keeping an old plan value.
    if (typeof setEntitlements === 'function') setEntitlements(entitlements ?? null);
  }, [query.data, setUser, setEntitlements]);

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
