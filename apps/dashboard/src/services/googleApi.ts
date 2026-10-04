import api from './client';

// The customer's own Google account, connected through Google sign-in so the
// bot reads their Sheets/Docs with their credentials (and they pick the exact
// files to share in Google's file picker — nothing to "share with an email").

export interface GoogleConnection {
  configured: boolean;     // server has an OAuth client set up
  connected: boolean;
  needsReconnect: boolean; // Google revoked the grant, or it lacks file access — connect again
  missingScope: boolean;   // signed in, but the Drive-files permission was left unticked
  email: string | null;
  connectedAt: string | null;
}

export interface PickerConfig {
  accessToken: string;
  apiKey: string;
  appId: string;
}

export const getGoogleConnection = () =>
  api.get<GoogleConnection>('/google/connection').then((r) => r.data);

/** URL to send the browser to; Google returns to `returnTo` on the dashboard. */
export const startGoogleConnect = (returnTo: string) =>
  api.get<{ url: string }>('/google/oauth/start', { params: { returnTo } }).then((r) => r.data.url);

export const disconnectGoogle = () =>
  api.delete<{ disconnected: boolean }>('/google/connection').then((r) => r.data);

export const getPickerConfig = () =>
  api.get<PickerConfig>('/google/picker').then((r) => r.data);
