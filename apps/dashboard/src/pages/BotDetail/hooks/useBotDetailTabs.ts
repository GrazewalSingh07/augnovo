import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { TABS } from '../constants';

export type TabId = typeof TABS[number]['id'];

export function useBotDetailTabs() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as TabId | null;
  const [activeTab, setActiveTabState] = useState<TabId>(
    TABS.some(t => t.id === tabParam) ? tabParam! : 'overview'
  );

  const setActiveTab = (tab: TabId) => {
    setActiveTabState(tab);
    setSearchParams({ tab }, { replace: true });
  };

  return { TABS, activeTab, setActiveTab };
}
