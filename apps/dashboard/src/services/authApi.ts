import api from './client';
import type { LoginPayload, RegisterPayload } from '@/types/auth';

export const loginUser = (payload: LoginPayload) =>
  api.post('/auth/login', payload).then((r) => r.data);

export const registerUser = (payload: RegisterPayload) =>
  api.post('/auth/register', payload).then((r) => r.data);

/** Send an email OTP for the given purpose. Used pre-register and pre-reset. */
export const sendEmailOtp = (target: string, purpose: 'register' | 'reset-password') =>
  api.post('/auth/send-otp', { target, type: 'email', purpose }).then((r) => r.data);

export const getCurrentUser = () =>
  api.get('/auth/me').then((r) => r.data);

export const checkEmailAvailability = (email: string) =>
  api.post('/auth/check-email', { email }).then((r) => r.data);
