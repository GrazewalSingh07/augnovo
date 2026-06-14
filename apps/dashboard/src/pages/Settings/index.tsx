import { useState } from 'react';
import { ArrowLeft, Camera } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import Button from '@/components/ui/Button';

const PROFILE_FIELDS = [
  { key: 'name', label: 'Full Name', placeholder: 'Enter your full name' },
  { key: 'email', label: 'Email Address', placeholder: 'Enter your email' },
  { key: 'jobTitle', label: 'Job Title', placeholder: 'Enter your job title' },
  { key: 'location', label: 'Location', placeholder: 'Enter your location' },
] as const;

const PASSWORD_FIELDS = [
  { key: 'current', label: 'Current Password', placeholder: '••••••••' },
  { key: 'new', label: 'New Password', placeholder: '••••••••' },
  { key: 'confirm', label: 'Confirm New', placeholder: '••••••••' },
] as const;

export default function Settings() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
    jobTitle: 'Senior AI Engineer',
    location: 'San Francisco, CA',
  });

  const [passwords, setPasswords] = useState({
    current: '',
    new: '',
    confirm: '',
  });

  const updateProfile = (key: string, value: string) =>
    setProfile((prev) => ({ ...prev, [key]: value }));

  const updatePassword = (key: string, value: string) =>
    setPasswords((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="p-8 max-w-[1200px] mx-auto flex flex-col gap-8">
      {/* Header */}
      <div>
        <button onClick={() => navigate(-1)} className="text-muted hover:text-white mb-2 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-2xl font-bold text-white">Profile Information</h1>
        <p className="text-muted text-sm mt-1">
          Manage your personal details and how you appear across the workspace.
        </p>
      </div>

      {/* Profile Card */}
      <div className="bg-card border border-border rounded-xl p-8">
        {/* Avatar upload */}
        <div className="flex items-center gap-5 mb-8">
          <div className="w-16 h-16 rounded-full border-2 border-dashed border-border flex items-center justify-center text-muted">
            <Camera size={22} />
          </div>
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm">Upload New</Button>
            <button className="text-accent text-sm font-medium hover:underline">Remove</button>
          </div>
          <span className="text-dim text-xs">Recommended size: 800x800px. Max 2MB.</span>
        </div>

        {/* Profile fields — 2 col grid */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 mb-6">
          {PROFILE_FIELDS.map((field) => (
            <div key={field.key} className="flex flex-col gap-2">
              <label className="text-muted text-xs font-medium">{field.label}</label>
              <input
                type={field.key === 'email' ? 'email' : 'text'}
                value={profile[field.key as keyof typeof profile]}
                onChange={(e) => updateProfile(field.key, e.target.value)}
                placeholder={field.placeholder}
                className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors"
              />
            </div>
          ))}
        </div>

        {/* Save */}
        <div className="flex justify-end">
          <Button>Save Changes</Button>
        </div>
      </div>

      {/* Change Password */}
      <div>
        <h2 className="text-white text-lg font-bold mb-4">Change Password</h2>
        <div className="bg-card border border-border rounded-xl p-8">
          <div className="flex items-end gap-4">
            {PASSWORD_FIELDS.map((field) => (
              <div key={field.key} className="flex-1 flex flex-col gap-2">
                <label className="text-muted text-xs font-medium">{field.label}</label>
                <input
                  type="password"
                  value={passwords[field.key as keyof typeof passwords]}
                  onChange={(e) => updatePassword(field.key, e.target.value)}
                  placeholder={field.placeholder}
                  className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors"
                />
              </div>
            ))}
            <Button className="shrink-0">Update</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
