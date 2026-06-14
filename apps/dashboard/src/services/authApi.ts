import api from './client';
import type { LoginPayload, RegisterPayload } from '@/types/auth';

export const loginUser = (payload: LoginPayload) =>
  api.post('/auth/login', payload).then((r) => r.data);

export const registerUser = (payload: RegisterPayload) =>
  api.post('/auth/register', payload).then((r) => r.data);

export const getCurrentUser = () =>
  api.get('/auth/me').then((r) => r.data);
