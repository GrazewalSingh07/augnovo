import api from './client';

export interface BotConnector {
  _id: string;
  bot: string;
  type: 'google_sheets';
  name: string;
  description?: string;
  status: 'active' | 'error';
  lastError?: string;
  lastTestedAt?: string;
  config: { spreadsheetId: string; tabName?: string; sheetUrl?: string; title?: string; tabs?: ConnectorTab[] };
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
  sheet: string; // full Google Sheets URL or bare spreadsheet ID
  tabName?: string;
  description?: string;
}

export interface ConnectorMeta {
  configured: boolean;
  mode: 'service_account' | 'api_key' | null;
  serviceAccountEmail: string | null;
}

export const getConnectorMeta = (botId: string) =>
  api.get<ConnectorMeta>(`/bots/${botId}/connectors/meta`).then((r) => r.data);

export const getConnectors = (botId: string) =>
  api.get<BotConnector[]>(`/bots/${botId}/connectors`).then((r) => r.data);

export const createConnector = (botId: string, data: CreateConnectorInput) =>
  api.post<{ connector: BotConnector; preview: ConnectorPreview }>(`/bots/${botId}/connectors`, data).then((r) => r.data);

export const testConnectorConfig = (botId: string, data: { sheet: string; tabName?: string }) =>
  api.post<ConnectorPreview>(`/bots/${botId}/connectors/test`, data).then((r) => r.data);

export const testConnector = (botId: string, connectorId: string) =>
  api.post<{ connector: BotConnector; preview: ConnectorPreview }>(`/bots/${botId}/connectors/${connectorId}/test`).then((r) => r.data);

export const deleteConnector = (botId: string, connectorId: string) =>
  api.delete(`/bots/${botId}/connectors/${connectorId}`).then((r) => r.data);
