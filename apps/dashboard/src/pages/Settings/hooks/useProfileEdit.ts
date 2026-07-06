import { useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/components/ui/Toast';
import api from '@/services/client';
import type { User } from '@/types/auth';

export function useProfileEdit(user: User | null) {
  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
    jobTitle: '',
    location: '',
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const { toast } = useToast();
  const setUser = useAuthStore((s) => s.setUser);

  const handleSaveProfile = async () => {
    setProfileSaving(true);
    try {
      const { data } = await api.put('/auth/profile', { name: profile.name, phone: profile.email });
      setUser(data);
      toast('Profile updated', 'success');
    } catch (err: any) {
      toast(err.response?.data?.message || 'Failed to update profile', 'error');
    } finally {
      setProfileSaving(false);
    }
  };

  const updateProfile = (key: string, value: string) =>
    setProfile((prev) => ({ ...prev, [key]: value }));

  return { profile, profileSaving, updateProfile, handleSaveProfile };
}
