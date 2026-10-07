import api from './client';

// The customer's own Google account, connected through Google sign-in so the
// bot reads their Sheets/Docs with their credentials (and they pick the exact
// files to share in Google's file picker — nothing to "share with an email").

/** One connected Google account. A customer may connect several (one per
 *  client, say) and bind each sheet to the account that owns it. */
export interface GoogleAccount {
  id: string | null;
  email: string | null;
  connected: boolean;
  needsReconnect: boolean; // Google revoked the grant, or it lacks file access
  missingScope: boolean;   // signed in, but the Drive-files permission was left unticked
  connectedAt: string | null;
}

export interface GoogleConnection extends GoogleAccount {
  configured: boolean;     // server has an OAuth client set up
}

export interface GoogleAccounts {
  configured: boolean;
  accounts: GoogleAccount[];
}

export interface PickerConfig {
  accessToken: string;
  connectionId: string;
  email: string;
  apiKey: string;
  appId: string;
}

export const getGoogleConnection = (botId: string) =>
  api.get<GoogleConnection>('/google/connection', { params: { botId } }).then((r) => r.data);

/** URL to send the browser to; Google returns to `returnTo` on the dashboard.
 *  The account is connected FOR this bot only. */
export const startGoogleConnect = (returnTo: string, botId: string) =>
  api.get<{ url: string }>('/google/oauth/start', { params: { returnTo, botId } }).then((r) => r.data.url);

/** The Google accounts connected for THIS bot. Accounts connected on another
 *  bot are not returned — they belong to a different client. */
export const getGoogleAccounts = (botId: string) =>
  api.get<GoogleAccounts>('/google/connections', { params: { botId } }).then((r) => r.data);

/** Disconnect one account from this bot. */
export const disconnectGoogle = (botId: string, id?: string | null) =>
  api.delete<{ disconnected: boolean }>('/google/connection', { params: { botId, ...(id ? { id } : {}) } }).then((r) => r.data);

/** A picker token for this bot's connected account. */
export const getPickerConfig = (botId: string, connectionId?: string | null) =>
  api.get<PickerConfig>('/google/picker', { params: { botId, ...(connectionId ? { connectionId } : {}) } }).then((r) => r.data);
