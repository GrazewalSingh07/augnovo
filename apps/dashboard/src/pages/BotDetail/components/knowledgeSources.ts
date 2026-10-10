import type { FeatureName } from '@/types/entitlements';

/**
 * Registry of the ways knowledge can be added to a bot. The Knowledge Base
 * tab renders one tile per entry, so adding a connector (Google Docs,
 * Notion, …) is one entry here plus its modal — no layout changes.
 */
export type SourceAction = 'upload' | 'crawl' | 'sheets' | 'docs' | 'notion';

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
    description: 'PDF, CSV, TXT or Markdown. Indexed once, searchable straight away.',
    hint: 'Drag files onto this tile · up to 50 MB each · for big spreadsheets, connect a sheet instead',
    cta: 'Choose files',
  },
  {
    id: 'crawl',
    title: 'Crawl a website',
    description: 'Point the bot at your site and it reads the pages you pick.',
    hint: 'Re-crawl any time to pick up changes',
    cta: 'Crawl site',
  },
  {
    id: 'docs',
    title: 'Google Docs',
    description: 'Connect a Google Doc — policies, handbooks, guides. Indexed like an upload, re-indexed when the doc changes.',
    hint: 'Kept current for you · £20/month add-on on any paid plan',
    cta: 'Connect doc',
    feature: 'docsConnector',
  },
  {
    id: 'sheets',
    title: 'Google Sheets',
    description: 'Connect a spreadsheet the bot reads live — prices, stock, trackers, schedules.',
    hint: 'Always current · £20/month add-on on any paid plan',
    cta: 'Connect sheet',
    feature: 'connectors',
    live: true,
  },
];
