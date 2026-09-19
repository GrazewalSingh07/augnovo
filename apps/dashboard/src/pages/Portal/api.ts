import axios from 'axios';
import { useClientAuthStore } from './store';

const BASE = import.meta.env.VITE_API_URL || '/api';

const portalApi = axios.create({ baseURL: BASE });

portalApi.interceptors.request.use((config) => {
  const token = useClientAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export default portalApi;

export const fetchPortalMeta = (token: string) =>
  axios.get(`${BASE}/portal/${token}`).then(r => r.data);

export const fetchPortalAnalytics = (token: string) =>
  axios.get(`${BASE}/portal/${token}/analytics`).then(r => r.data);

export const fetchPortalSessions = (token: string) =>
  axios.get(`${BASE}/portal/${token}/sessions`).then(r => r.data);

export const fetchPortalLeads = (token: string) =>
  axios.get(`${BASE}/portal/${token}/leads`).then(r => r.data);

export const fetchPortalIssues = (token: string) =>
  axios.get(`${BASE}/portal/${token}/issues`).then(r => r.data);

export const fetchAllClientIssues = () =>
  portalApi.get(`${BASE}/portal/client/issues`).then(r => r.data);
