import api from './client';

// The customer's own Microsoft account (personal or work), connected through
// Microsoft sign-in so the bot reads their Excel workbooks and Word documents
// with their credentials. Same shape as googleApi, per bot.

export interface MicrosoftAccount {
  id: string | null;
  email: string | null;
  accountType: 'personal' | 'work';
  connected: boolean;
  needsReconnect: boolean;
  missingScope: boolean;
  connectedAt: string | null;
}

export interface MicrosoftAccounts {
  configured: boolean;     // server has the Entra app set up
  accounts: MicrosoftAccount[];
  adminConsentUrl: string | null; // for a work tenant whose IT must approve the app once
}

/** A file in the account's OneDrive as the picker shows it. `driveId:itemId` is the reference the connector stores. */
export interface MicrosoftFile {
  driveId: string;
  itemId: string;
  name: string;
  webUrl: string;
  size: number;
  lastModified: string | null;
  kind: 'excel' | 'word' | null;
  owner?: string;
}

export const fileRef = (f: Pick<MicrosoftFile, 'driveId' | 'itemId'>) => `${f.driveId}:${f.itemId}`;

export const getMicrosoftAccounts = (botId: string) =>
  api.get<MicrosoftAccounts>('/microsoft/connections', { params: { botId } }).then((r) => r.data);

export const startMicrosoftConnect = (returnTo: string, botId: string) =>
  api.get<{ url: string }>('/microsoft/oauth/start', { params: { returnTo, botId } }).then((r) => r.data.url);

export const disconnectMicrosoft = (botId: string, id?: string | null) =>
  api.delete<{ disconnected: boolean }>('/microsoft/connection', { params: { botId, ...(id ? { id } : {}) } }).then((r) => r.data);

/** Recent Excel or Word files in the connected account's own OneDrive. */
export const listMicrosoftFiles = (botId: string, kind: 'excel' | 'word', connectionId?: string | null) =>
  api.get<{ connectionId: string; email: string; files: MicrosoftFile[] }>('/microsoft/files', { params: { botId, kind, ...(connectionId ? { connectionId } : {}) } }).then((r) => r.data);

/** A pasted OneDrive / SharePoint sharing link → the file it points at. */
export const resolveMicrosoftLink = (botId: string, link: string, connectionId?: string | null) =>
  api.post<MicrosoftFile>('/microsoft/resolve', { botId, link, connectionId: connectionId || null }).then((r) => r.data);
