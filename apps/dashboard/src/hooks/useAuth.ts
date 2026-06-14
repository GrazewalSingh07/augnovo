import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '@/api/client';
import { useAuthStore } from '@/store/authStore';
import type { LoginPayload, RegisterPayload } from '@/types/auth';

export function useLogin() {
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const { setAuth }           = useAuthStore();
  const navigate              = useNavigate();

  const login = async (payload: LoginPayload) => {
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', payload);
      setAuth(data.token, data.user);
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return { login, loading, error };
}

export function useRegister() {
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const { setAuth }           = useAuthStore();
  const navigate              = useNavigate();

  const register = async (payload: RegisterPayload) => {
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/register', payload);
      setAuth(data.token, data.user);
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return { register, loading, error };
}
