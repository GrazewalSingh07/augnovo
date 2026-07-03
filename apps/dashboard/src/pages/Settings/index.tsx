import { useState } from 'react';
import { Camera, AlertTriangle, X } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useSubscription, useCancelSubscription, useResumeSubscription } from '@/hooks/queries';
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

const CANCEL_REASONS = [
  'Too expensive',
  'Not using it enough',
  'Missing features I need',
  'Switching to a competitor',
  'Technical issues',
  'Just testing / temporary project',
  'Other',
];

export default function Settings() {
  const user = useAuthStore((s) => s.user);
  const { data: sub } = useSubscription();
  const cancelSub = useCancelSubscription();
  const resumeSub = useResumeSubscription();

  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
    jobTitle: '',
    location: '',
  });

  const [passwords, setPasswords] = useState({ current: '', new: '', confirm: '' });
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelNote, setCancelNote] = useState('');

  const updateProfile = (key: string, value: string) =>
    setProfile((prev) => ({ ...prev, [key]: value }));

  const updatePassword = (key: string, value: string) =>
    setPasswords((prev) => ({ ...prev, [key]: value }));

  const hasPaidPlan = sub?.plan && !sub.plan.isFree;
  const renewDate = sub?.currentPeriodEnd
    ? new Date(sub.currentPeriodEnd).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null;

  const handleCancel = () => {
    cancelSub.mutate(undefined, {
      onSuccess: () => {
        setShowCancelModal(false);
        setCancelReason('');
        setCancelNote('');
      },
    });
  };

  return (
    <div className="px-7 py-5 flex flex-col gap-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Account & Settings</h1>
        <p className="text-muted text-sm mt-1">
          Manage your personal details, security, and subscription.
        </p>
      </div>

      {/* Profile Card */}
      <div className="bg-card border border-border rounded-xl p-8">
        <h2 className="text-white text-lg font-bold mb-6">Profile Information</h2>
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
        <div className="flex justify-end">
          <Button>Save Changes</Button>
        </div>
      </div>

      {/* Change Password */}
      <div className="bg-card border border-border rounded-xl p-8">
        <h2 className="text-white text-lg font-bold mb-6">Change Password</h2>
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

      {/* Subscription Management — only for paid plans */}
      {hasPaidPlan && (
        <div className="bg-card border border-border rounded-xl p-8">
          <h2 className="text-white text-lg font-bold mb-2">Subscription</h2>
          <p className="text-muted text-sm mb-6">Manage your current subscription plan.</p>

          <div className="flex items-center justify-between bg-surface border border-border rounded-xl px-5 py-4">
            <div>
              <p className="text-white text-sm font-medium">{sub.plan.name} — ${sub.plan.price}/mo</p>
              {sub.cancelAtPeriodEnd ? (
                <p className="text-yellow-400 text-xs mt-1 flex items-center gap-1.5">
                  <AlertTriangle size={12} />
                  Cancels on {renewDate}
                </p>
              ) : (
                <p className="text-muted text-xs mt-1">Renews on {renewDate}</p>
              )}
            </div>

            {sub.cancelAtPeriodEnd ? (
              <Button
                variant="outline"
                size="sm"
                loading={resumeSub.isPending}
                onClick={() => resumeSub.mutate()}
              >
                Resume Subscription
              </Button>
            ) : (
              <button
                onClick={() => setShowCancelModal(true)}
                className="text-red-400 hover:text-red-300 text-sm transition-colors"
              >
                Cancel subscription
              </button>
            )}
          </div>
        </div>
      )}

      {/* Danger Zone */}
      <div className="bg-card border border-red-500/20 rounded-xl p-8">
        <h2 className="text-red-400 text-lg font-bold mb-2">Danger Zone</h2>
        <p className="text-muted text-sm mb-4">Permanently delete your account and all associated data. This action cannot be undone.</p>
        <button className="bg-red-500/10 text-red-400 hover:bg-red-500/20 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors">
          Delete Account
        </button>
      </div>

      {/* Cancel Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-card border border-border rounded-2xl w-[440px] p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-white text-lg font-semibold">Cancel subscription</h3>
              <button onClick={() => setShowCancelModal(false)} className="text-muted hover:text-white"><X size={18} /></button>
            </div>

            <p className="text-muted text-sm mb-5">
              We're sorry to see you go. Your {sub?.plan?.name} plan will remain active until <span className="text-white font-medium">{renewDate}</span>. You won't be charged again.
            </p>

            <p className="text-white text-sm font-medium mb-3">Why are you cancelling?</p>
            <div className="space-y-2 mb-4">
              {CANCEL_REASONS.map((reason) => (
                <button key={reason} type="button" onClick={() => setCancelReason(reason)} className="flex items-center gap-3 text-left w-full group">
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                    cancelReason === reason ? 'border-accent bg-accent' : 'border-border group-hover:border-muted'
                  }`}>
                    {cancelReason === reason && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <span className="text-sm text-gray-300">{reason}</span>
                </button>
              ))}
            </div>

            {cancelReason === 'Other' && (
              <textarea
                value={cancelNote}
                onChange={(e) => setCancelNote(e.target.value)}
                placeholder="Tell us more (optional)..."
                rows={3}
                className="w-full bg-surface border border-border rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-accent/50 resize-none mb-4"
              />
            )}

            <div className="flex justify-end gap-3 mt-2">
              <button onClick={() => setShowCancelModal(false)} className="px-4 py-2.5 text-sm text-muted hover:text-white transition-colors">
                Keep my plan
              </button>
              <button
                onClick={handleCancel}
                disabled={!cancelReason || cancelSub.isPending}
                className="bg-red-500/10 text-red-400 hover:bg-red-500/20 px-5 py-2.5 rounded-xl text-sm font-medium disabled:opacity-40 transition-colors"
              >
                {cancelSub.isPending ? 'Cancelling...' : 'Cancel subscription'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
