import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { loginUser, registerUser } from '@/services/authApi';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/components/ui/Toast';
import type { LoginPayload, RegisterPayload } from '@/types/auth';

export function useLogin() {
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const { setAuth }           = useAuthStore();
  const { toast }             = useToast();
  const navigate              = useNavigate();
  const [params]              = useSearchParams();

  const login = async (payload: LoginPayload) => {
    setError('');
    setLoading(true);
    try {
      const data = await loginUser(payload);
      setAuth(data.token, data.user);
      if (data.reactivated) {
        toast('Welcome back — your account is active again and your bots are back online.', 'success');
      }
      const redirect = params.get('redirect');
      if (redirect) {
        navigate(redirect, { replace: true });
      } else if (!data.user.onboardingCompleted) {
        navigate('/billing?scrollToPlans=1', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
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
  const [params]              = useSearchParams();

  const register = async (payload: RegisterPayload) => {
    setError('');
    setLoading(true);
    try {
      const data = await registerUser(payload);
      setAuth(data.token, data.user);
      navigate(params.get('redirect') || '/billing', { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return { register, loading, error };
}
