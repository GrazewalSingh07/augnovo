import axios from 'axios';
import { useAuthStore } from '@/store/authStore';
import { useApiStatus } from '@/store/apiStatus';
import { useUpgradeModal } from '@/store/upgradeModalStore';
import { useAddonModal } from '@/store/addonModalStore';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => {
    // API responded — clear down state
    if (useApiStatus.getState().isDown) useApiStatus.getState().setDown(false);
    return res;
  },
  (err) => {
    if (err.response?.status === 401 && !err.config?.url?.includes('/auth/login')) {
      useAuthStore.getState().logout();
      window.location.href = '/login';
    } else if (err.response?.status === 402 && err.response?.data?.code === 'ADDON_REQUIRED') {
      const data = err.response.data;
      useAddonModal.getState().openAddon({ key: data.feature, projectId: data.projectId || null });
    } else if (err.response?.status === 402 && err.response?.data?.code === 'PLAN_LIMIT_EXCEEDED') {
      const data = err.response.data;
      const key = data.feature ? `upgrade-dismissed:${data.feature}` : `upgrade-dismissed:${data.resource}`;
      if (!localStorage.getItem(key)) useUpgradeModal.getState().openModal(data);
    } else if (!err.response) {
      // Network error — API is down
      useApiStatus.getState().setDown(true);
    }
    return Promise.reject(err);
  }
);

export default api;
