import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/services/client';
import { useToast } from '@/components/ui/Toast';
import type { Session } from '@/types/bot';

export function useLeadsSessions(botId: string) {
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [newTag, setNewTag] = useState('');
  const [summarizing, setSummarizing] = useState(false);
  const qc = useQueryClient();
  const { toast } = useToast();

  // Opening a conversation marks it read — locally at once so the row and the
  // tab badge update without waiting, then on the server.
  const openSession = (session: Session) => {
    setSelectedSession(session);
    if (!session.unread) return;
    const now = new Date().toISOString();
    qc.setQueryData<Session[]>(['sessions', botId, tagFilter, dateFrom, dateTo, sortBy], (old) =>
      old?.map(s => (s.sessionId === session.sessionId ? { ...s, unread: false, readAt: now } : s)));
    qc.setQueryData<{ unread: number }>(['unread', botId], (old) => ({ unread: Math.max(0, (old?.unread ?? 1) - 1) }));
    api.put(`/bots/${botId}/sessions/${encodeURIComponent(session.sessionId)}/read`)
      .catch(() => {})
      .finally(() => qc.invalidateQueries({ queryKey: ['unread', botId] }));
  };

  const generateSummary = async (session: Session) => {
    setSummarizing(true);
    try {
      const { data } = await api.post(`/bots/${botId}/sessions/${session.sessionId}/summary`);
      qc.invalidateQueries({ queryKey: ['sessions', botId] });
      if (selectedSession?.sessionId === session.sessionId) {
        setSelectedSession({ ...session, summary: data.summary });
      }
    } catch {
      toast('Could not generate the summary. Please try again.', 'error');
    } finally {
      setSummarizing(false);
    }
  };

  // Build query params
  const params = new URLSearchParams();
  if (tagFilter) params.set('tag', tagFilter);
  if (dateFrom) params.set('from', dateFrom);
  if (dateTo) params.set('to', dateTo);
  if (sortBy) params.set('sort', sortBy);

  const { data: sessions = [], isLoading } = useQuery<Session[]>({
    queryKey: ['sessions', botId, tagFilter, dateFrom, dateTo, sortBy],
    queryFn: () => api.get(`/bots/${botId}/sessions?${params.toString()}`).then(r => r.data),
  });

  // Collect all unique tags for the filter dropdown
  const allTags = [...new Set(sessions.flatMap(s => s.tags))].sort();

  const filtered = sessions.filter(s => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    const leadValues = s.lead ? Object.values(s.lead).join(' ').toLowerCase() : '';
    return leadValues.includes(q) || (s.lastContent?.toLowerCase().includes(q));
  });

  const addTag = async (session: Session, tag: string) => {
    if (!tag.trim() || session.tags.includes(tag.trim().toLowerCase())) return;
    const updated = [...session.tags, tag.trim().toLowerCase()];
    await api.put(`/bots/${botId}/sessions/${session.sessionId}`, { tags: updated });
    qc.invalidateQueries({ queryKey: ['sessions', botId] });
    if (selectedSession?.sessionId === session.sessionId) {
      setSelectedSession({ ...session, tags: updated });
    }
  };

  const removeTag = async (session: Session, tag: string) => {
    const updated = session.tags.filter(t => t !== tag);
    await api.put(`/bots/${botId}/sessions/${session.sessionId}`, { tags: updated });
    qc.invalidateQueries({ queryKey: ['sessions', botId] });
    if (selectedSession?.sessionId === session.sessionId) {
      setSelectedSession({ ...session, tags: updated });
    }
  };

  return {
    // States
    selectedSession,
    setSelectedSession,
    openSession,
    searchQuery,
    setSearchQuery,
    tagFilter,
    setTagFilter,
    sortBy,
    setSortBy,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    newTag,
    setNewTag,
    summarizing,
    // Data
    sessions,
    isLoading,
    allTags,
    filtered,
    // Functions
    generateSummary,
    addTag,
    removeTag,
  };
}
