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

export const getGoogleConnection = () =>
  api.get<GoogleConnection>('/google/connection').then((r) => r.data);

/** URL to send the browser to; Google returns to `returnTo` on the dashboard. */
export const startGoogleConnect = (returnTo: string) =>
  api.get<{ url: string }>('/google/oauth/start', { params: { returnTo } }).then((r) => r.data.url);

/** Every Google account this customer has connected. */
export const getGoogleAccounts = () =>
  api.get<GoogleAccounts>('/google/connections').then((r) => r.data);

/** Disconnect one account (or the only one when no id is given). */
export const disconnectGoogle = (id?: string | null) =>
  api.delete<{ disconnected: boolean }>('/google/connection', { params: id ? { id } : {} }).then((r) => r.data);

/** A picker token for one specific connected account. */
export const getPickerConfig = (connectionId?: string | null) =>
  api.get<PickerConfig>('/google/picker', { params: connectionId ? { connectionId } : {} }).then((r) => r.data);
