import axios from 'axios';
import { useAuthStore } from '@/store/authStore';
import { useApiStatus } from '@/store/apiStatus';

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
    if (err.response?.status === 401) {
      useAuthStore.getState().logout();
      window.location.href = '/login';
    } else if (!err.response) {
      // Network error — API is down
      useApiStatus.getState().setDown(true);
    }
    return Promise.reject(err);
  }
);

export default api;
