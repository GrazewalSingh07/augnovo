import type { FeatureName } from '@/types/entitlements';

/**
 * Registry of the ways knowledge can be added to a bot. The Knowledge Base
 * tab renders one tile per entry, so adding a connector (Google Docs,
 * Notion, …) is one entry here plus its modal — no layout changes.
 */
export type SourceAction = 'upload' | 'text' | 'crawl' | 'sheets' | 'docs' | 'notion';

export interface KnowledgeSource {
  id: SourceAction;
  title: string;
  description: string;
  hint: string;                 // small print under the description (formats, plan, freshness)
  cta: string;
  feature?: FeatureName;        // plan gate — prompts upgrade when missing
  live?: boolean;               // fetched at answer time rather than indexed
  comingSoon?: boolean;
}

export const KNOWLEDGE_SOURCES: KnowledgeSource[] = [
  {
    id: 'upload',
    title: 'Upload files',
    description: 'PDF, DOCX or TXT documents. Indexed once, searchable straight away.',
    hint: 'Drag files onto this tile · up to 50 MB each',
    cta: 'Choose files',
  },
  {
    id: 'text',
    title: 'Paste text',
    description: 'FAQs, policies, product notes — anything you can paste.',
    hint: 'Good for short, hand-written answers',
    cta: 'Add text',
  },
  {
    id: 'crawl',
    title: 'Crawl a website',
    description: 'Point the bot at your site and it reads the pages you pick.',
    hint: 'Re-crawl any time to pick up changes',
    cta: 'Crawl site',
  },
  {
    id: 'sheets',
    title: 'Google Sheets',
    description: 'Connect a spreadsheet the bot reads live — prices, stock, trackers, schedules.',
    hint: 'Always current · Business and Enterprise',
    cta: 'Connect sheet',
    feature: 'connectors',
    live: true,
  },
  {
    id: 'docs',
    title: 'Google Docs',
    description: 'Connect a Doc. It is indexed like a file; press Sync after you edit it.',
    hint: 'Manual sync · Business and Enterprise',
    cta: 'Connect doc',
    feature: 'connectors',
  },
  {
    id: 'notion',
    title: 'Notion',
    description: 'Sync pages and databases from a Notion workspace.',
    hint: 'Coming soon',
    cta: 'Coming soon',
    feature: 'connectors',
    live: true,
    comingSoon: true,
  },
];
