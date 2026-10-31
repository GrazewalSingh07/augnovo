import api from './client';

export interface BotConnector {
  _id: string;
  bot: string;
  type: 'google_sheets' | 'google_docs' | 'excel' | 'word';
  name: string;
  description?: string;
  status: 'active' | 'error';
  lastError?: string;
  lastTestedAt?: string;
  config: {
    auth?: { type: 'oauth' | 'service_account' | 'microsoft'; user?: string | null; connection?: string | null; msConnection?: string | null; email?: string };
    // excel / word — the OneDrive item
    driveId?: string; itemId?: string; fileName?: string; webUrl?: string; modifiedTime?: string;
    spreadsheetId?: string; tabName?: string; sheetUrl?: string; title?: string; tabs?: ConnectorTab[];
    // google_docs
    documentId?: string; docUrl?: string; revisionId?: string; document?: string; lastSyncedAt?: string; lastIndexedAt?: string; wordCount?: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ConnectorTab {
  title: string;
  rowCount: number;
  headers: string[];
}

export interface ConnectorPreview {
  title: string;
  tabs: ConnectorTab[];
  /** First tab's header row */
  headers: string[];
  /** Rows across all connected tabs (grid size, so an upper bound) */
  rowCount: number;
}

export interface CreateConnectorInput {
  name: string;
  type?: 'google_sheets' | 'google_docs' | 'excel' | 'word';
  /** 'oauth' = read with the owner's connected Google account (file picked in the Google dialog) */
  auth?: 'oauth' | 'service_account';
  /** Which connected Google account owns this file — a bot can mix accounts */
  connectionId?: string | null;
  sheet?: string; // full Google Sheets URL or bare spreadsheet ID
  tabName?: string;
  doc?: string;   // full Google Docs URL or bare document ID
  /** excel / word: "driveId:itemId" from the Microsoft file picker, or a OneDrive sharing link */
  file?: string;
  description?: string;
}

export interface DocConnectorPreview {
  title: string;
  wordCount: number;
  images?: number;   // images/drawings in the doc — not indexed, so the owner knows
  preview?: string;
}

export interface ConnectorMeta {
  configured: boolean;
  mode: 'service_account' | 'api_key' | null;
  serviceAccountEmail: string | null;
  /** Google sign-in (per-customer OAuth) is set up on this server */
  oauthConfigured?: boolean;
  /** Microsoft sign-in (Entra app) is set up on this server */
  microsoftConfigured?: boolean;
  /** Connectors already on this bot, and the per-bot cap */
  used?: number;
  max?: number;
}

export const getConnectorMeta = (botId: string) =>
  api.get<ConnectorMeta>(`/bots/${botId}/connectors/meta`).then((r) => r.data);

export const getConnectors = (botId: string) =>
  api.get<BotConnector[]>(`/bots/${botId}/connectors`).then((r) => r.data);

export const createConnector = (botId: string, data: CreateConnectorInput) =>
  api.post<{ connector: BotConnector; preview: ConnectorPreview }>(`/bots/${botId}/connectors`, data).then((r) => r.data);

export const testConnectorConfig = (botId: string, data: { sheet: string; tabName?: string; auth?: 'oauth' | 'service_account'; connectionId?: string | null }) =>
  api.post<ConnectorPreview>(`/bots/${botId}/connectors/test`, data).then((r) => r.data);

export const testDocConnectorConfig = (botId: string, data: { doc: string; auth?: 'oauth' | 'service_account'; connectionId?: string | null }) =>
  api.post<DocConnectorPreview>(`/bots/${botId}/connectors/test`, { ...data, type: 'google_docs' }).then((r) => r.data);

export const testConnector = (botId: string, connectorId: string) =>
  api.post<{ connector: BotConnector; preview: ConnectorPreview }>(`/bots/${botId}/connectors/${connectorId}/test`).then((r) => r.data);

// Re-sync every connected Google Doc whose revision changed (throttled server-side)
export const syncDocConnectors = (botId: string) =>
  api.post<{ checked: number; changed: number }>(`/bots/${botId}/connectors/sync-docs`).then((r) => r.data);

export const deleteConnector = (botId: string, connectorId: string) =>
  api.delete(`/bots/${botId}/connectors/${connectorId}`).then((r) => r.data);

/** Dry run for an Excel workbook: resolve the OneDrive file, read its sheets. */
export const testMicrosoftConnectorConfig = (botId: string, data: { type: 'excel'; file: string; tabName?: string; connectionId?: string | null }) =>
  api.post<ConnectorPreview>(`/bots/${botId}/connectors/test`, data).then((r) => r.data);

/** Dry run for a Word document: resolve the OneDrive file, convert it, show what would be indexed. */
export const testMicrosoftDocConfig = (botId: string, data: { type: 'word'; file: string; connectionId?: string | null }) =>
  api.post<DocConnectorPreview>(`/bots/${botId}/connectors/test`, data).then((r) => r.data);
