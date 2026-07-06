import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import api from '@/services/client';

export function usePasswordChange() {
  const [passwords, setPasswords] = useState({ current: '', new: '', confirm: '' });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const { toast } = useToast();

  const handleChangePassword = async () => {
    if (passwords.new !== passwords.confirm) {
      toast('Passwords do not match', 'error');
      return;
    }
    if (passwords.new.length < 6) {
      toast('Password must be at least 6 characters', 'error');
      return;
    }
    setPasswordSaving(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword: passwords.current,
        newPassword: passwords.new,
      });
      setPasswords({ current: '', new: '', confirm: '' });
      toast('Password updated', 'success');
    } catch (err: any) {
      toast(err.response?.data?.message || 'Failed to update password', 'error');
    } finally {
      setPasswordSaving(false);
    }
  };

  const updatePassword = (key: string, value: string) =>
    setPasswords((prev) => ({ ...prev, [key]: value }));

  return { passwords, passwordSaving, updatePassword, handleChangePassword };
}
