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

  // A PWA bot's users sign in by email, so the lead form (a visitor-details
  // prompt in the embeddable widget) does not apply to it — the tab is only
  // offered for embeddable bots.
  const TABS = useMemo(() => {
    // ...and its conversations are with signed-in users, not leads.
    if (isPwa) return [...BASE_TABS.filter((t) => t.id !== 'lead-form').map((t) => (t.id === 'leads' ? { ...t, label: 'Chat History' } : t)), PWA_TAB];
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
