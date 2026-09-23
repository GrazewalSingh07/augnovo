export const queryKeys = {
  me: () => ['auth', 'me'] as const,
  dashboard: {
    stats: () => ['dashboard', 'stats'] as const,
  },
  projects: {
    all: () => ['projects'] as const,
    list: () => ['projects', 'list'] as const,
    detail: (id: string) => ['projects', 'detail', id] as const,
    bots: (projectId: string) => ['projects', projectId, 'bots'] as const,
  },
  bots: {
    all: () => ['bots'] as const,
    list: () => ['bots', 'list'] as const,
    detail: (id: string) => ['bots', 'detail', id] as const,
    templates: () => ['bots', 'templates'] as const,
  },
  documents: {
    list: (botId: string) => ['bots', botId, 'documents'] as const,
  },
  connectors: {
    list: (botId: string) => ['bots', botId, 'connectors'] as const,
    meta: (botId: string) => ['bots', botId, 'connectors', 'meta'] as const,
  },
};
