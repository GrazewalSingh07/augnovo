import axios from 'axios';
import { useClientAuthStore } from './store';

const BASE = import.meta.env.VITE_API_URL || '/api';

// Authenticated portal client — portal DATA endpoints require the client's
// login token (the bare portal token is no longer enough, since guessable
// subdomains resolve to it).
const portalApi = axios.create({ baseURL: BASE });

portalApi.interceptors.request.use((config) => {
  const token = useClientAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Expired/invalid client session → clear it; the dashboard's auth guard then
// redirects to the portal login.
portalApi.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) useClientAuthStore.getState().logout();
    return Promise.reject(err);
  },
);

export default portalApi;

// Dual-mode: anonymous requests get login-screen branding only
// ({ requiresLogin: true, bots: [] }); with the client's login token attached
// (portalApi interceptor) the server returns the full project + bot roster.
export const fetchPortalMeta = (token: string) =>
  portalApi.get(`/portal/${token}`).then(r => r.data);

// Authenticated data endpoints
export const fetchPortalAnalytics = (token: string) =>
  portalApi.get(`/portal/${token}/analytics`).then(r => r.data);

export const fetchPortalSessions = (token: string) =>
  portalApi.get(`/portal/${token}/sessions`).then(r => r.data);

export const fetchPortalLeads = (token: string) =>
  portalApi.get(`/portal/${token}/leads`).then(r => r.data);

export const fetchPortalIssues = (token: string) =>
  portalApi.get(`/portal/${token}/issues`).then(r => r.data);

export const fetchAllClientIssues = () =>
  portalApi.get(`/portal/client/issues`).then(r => r.data);

// Bot drill-down: conversations, transcripts, leads, knowledge base
export const fetchPortalBotSessions = (token: string, botId: string) =>
  portalApi.get(`/portal/${token}/bots/${botId}/sessions`).then(r => r.data);

export const fetchPortalBotMessages = (token: string, botId: string, sessionId: string) =>
  portalApi.get(`/portal/${token}/bots/${botId}/sessions/${encodeURIComponent(sessionId)}/messages`).then(r => r.data);

export const fetchPortalBotLeads = (token: string, botId: string) =>
  portalApi.get(`/portal/${token}/bots/${botId}/leads`).then(r => r.data);

export const fetchPortalBotDocuments = (token: string, botId: string) =>
  portalApi.get(`/portal/${token}/bots/${botId}/documents`).then(r => r.data);

export const fetchPortalUsage = (token: string) =>
  portalApi.get(`/portal/${token}/usage`).then(r => r.data);

export const fetchPortalBotAppUsers = (token: string, botId: string) =>
  portalApi.get(`/portal/${token}/bots/${botId}/app-users`).then(r => r.data);
