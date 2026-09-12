import { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

const BASE_TABS = [
  { id: 'overview',    label: 'Overview' },
  { id: 'analytics',  label: 'Analytics' },
  { id: 'embed',      label: 'Chatbot & Embed' },
  { id: 'knowledge',  label: 'Knowledge Base' },
  { id: 'lead-form',  label: 'Lead Form' },
  { id: 'leads',      label: 'Leads & Chats' },
] as const;

const PWA_TAB = { id: 'app-users', label: 'App Users' } as const;

type BaseTabId = typeof BASE_TABS[number]['id'];
type TabId = BaseTabId | 'app-users';

export function useBotDetailTabs(isPwa = false) {
  const [searchParams, setSearchParams] = useSearchParams();

  const TABS = useMemo(() => {
    if (isPwa) return [...BASE_TABS, PWA_TAB];
    return BASE_TABS;
  }, [isPwa]);

  const allIds = TABS.map(t => t.id);
  const tabParam = searchParams.get('tab') as TabId | null;
  const [activeTab, setActiveTabState] = useState<TabId>(
    tabParam && allIds.includes(tabParam as any) ? tabParam! : 'overview'
  );

  const setActiveTab = (tab: TabId) => {
    setActiveTabState(tab);
    setSearchParams({ tab }, { replace: true });
  };

  return { TABS, activeTab, setActiveTab };
}
