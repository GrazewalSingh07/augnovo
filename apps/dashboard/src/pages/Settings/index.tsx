import { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { useSubscription, useResumeSubscription } from '@/hooks/queries';
import Button from '@/components/ui/Button';
import { PROFILE_FIELDS, PASSWORD_FIELDS, CANCEL_REASONS } from '@/constants/settings';
import { useProfileEdit } from './hooks/useProfileEdit';
import { usePasswordChange } from './hooks/usePasswordChange';
import { useSubscriptionCancel } from './hooks/useSubscriptionCancel';
import api from '@/services/client';

export default function Settings() {
  const user = useAuthStore((s) => s.user);
  const { logout } = useAuthStore();
  const { data: sub } = useSubscription();
  const navigate = useNavigate();
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const resumeSub = useResumeSubscription();

  const { profile, profileSaving, updateProfile, handleSaveProfile } = useProfileEdit(user);
  const { passwords, passwordSaving, updatePassword, handleChangePassword } = usePasswordChange();

  const {
    showCancelModal, setShowCancelModal,
    cancelReason, setCancelReason,
    cancelNote, setCancelNote,
    handleCancel, isPending: cancelPending,
  } = useSubscriptionCancel();

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete('/auth/account', { data: { currentPassword: deletePassword } });
      logout();
      navigate('/login', { replace: true });
    } catch (err: any) {
      // Surface the real reason instead of silently re-enabling the button.
      setDeleteError(err?.response?.data?.message || err?.message || 'Could not deactivate your account. Please try again or email support@augnovo.com.');
      setDeleting(false);
    }
  };

  const hasPaidPlan = sub?.plan && !sub.plan.isFree;
  const renewDate = sub?.currentPeriodEnd
    ? new Date(sub.currentPeriodEnd).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null;

  return (
    <div className="px-4 md:px-7 py-5 flex flex-col gap-8">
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5 mb-6">
          {PROFILE_FIELDS.map((field) => (
            <div key={field.key} className="flex flex-col gap-2">
              <label className="text-muted text-xs font-medium">{field.label}</label>
              <input maxLength={200}
                type={field.key === 'email' ? 'email' : 'text'}
                value={profile[field.key as keyof typeof profile] ?? ''}
                onChange={(e) => !field.disabled && updateProfile(field.key, e.target.value)}
                placeholder={field.placeholder}
                disabled={field.disabled}
                className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              />
              {field.disabled && <p className="text-dim text-xs">Cannot be changed after account creation.</p>}
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <Button onClick={handleSaveProfile} loading={profileSaving}>Save Changes</Button>
        </div>
      </div>

      {/* Change Password */}
      <div className="bg-card border border-border rounded-xl p-8">
        <h2 className="text-white text-lg font-bold mb-6">Change Password</h2>
        <div className="flex flex-col md:flex-row md:items-end gap-4">
          {PASSWORD_FIELDS.map((field) => (
            <div key={field.key} className="flex-1 flex flex-col gap-2">
              <label className="text-muted text-xs font-medium">{field.label}</label>
              <input maxLength={128}
                type="password"
                value={passwords[field.key as keyof typeof passwords]}
                onChange={(e) => updatePassword(field.key, e.target.value)}
                placeholder={field.placeholder}
                className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors"
              />
            </div>
          ))}
          <Button className="shrink-0" onClick={handleChangePassword} loading={passwordSaving}>Update</Button>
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
        <p className="text-muted text-sm mb-4">Deactivate your account. Your bots and client portals go offline and your subscription stops renewing. Everything you built is kept — log in again at any time to reactivate it.</p>
        <button
          onClick={() => { setShowDeleteModal(true); setDeleteConfirm(''); setDeleteError(''); }}
          className="bg-red-500/10 text-red-400 hover:bg-red-500/20 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors"
        >
          Deactivate Account
        </button>
      </div>

      {/* Delete Account Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-red-500/30 rounded-2xl w-full max-w-[420px] p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-white text-lg font-semibold">Deactivate Account</h3>
              <button onClick={() => setShowDeleteModal(false)} className="text-muted hover:text-white"><X size={18} /></button>
            </div>
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 mb-5 flex items-start gap-3">
              <AlertTriangle size={16} className="text-red-400 shrink-0 mt-0.5" />
              <p className="text-red-400 text-sm">Your chatbots stop answering and your client portals stop opening the moment you confirm. Your paid plan stops renewing at the end of the current period.</p>
            </div>
            <p className="text-muted text-xs mb-4">Nothing is deleted: projects, bots, knowledge, conversations and leads are all kept. Logging in again with your password reactivates the account and brings everything back online. To erase your data permanently, email support@augnovo.com.</p>
            <p className="text-muted text-sm mb-2">Type <span className="text-white font-mono">DEACTIVATE</span> to confirm:</p>
            <input maxLength={12}
              type="text"
              value={deleteConfirm}
              onChange={e => setDeleteConfirm(e.target.value)}
              placeholder="DEACTIVATE"
              className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-red-500/50 mb-4"
            />
            <p className="text-muted text-sm mb-2">Confirm with your password:</p>
            <input
              type="password"
              maxLength={128}
              autoComplete="current-password"
              value={deletePassword}
              onChange={e => setDeletePassword(e.target.value)}
              placeholder="Current password"
              className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-red-500/50 mb-4"
            />
            {deleteError && (
              <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2 mb-4">{deleteError}</p>
            )}
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setShowDeleteModal(false)}>Cancel</Button>
              <button
                onClick={handleDeleteAccount}
                disabled={deleteConfirm !== 'DEACTIVATE' || !deletePassword || deleting}
                className="bg-red-500 hover:bg-red-600 disabled:opacity-40 text-white px-5 py-2 rounded-xl text-sm font-semibold transition-colors"
              >
                {deleting ? 'Deleting...' : 'Delete my account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-[440px] max-h-[92vh] overflow-y-auto p-5 md:p-6">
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
                    cancelReason === reason ? 'border-accent bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]' : 'border-border group-hover:border-muted'
                  }`}>
                    {cancelReason === reason && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <span className="text-sm text-gray-300">{reason}</span>
                </button>
              ))}
            </div>

            {cancelReason === 'Other' && (
              <textarea maxLength={500}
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
                disabled={!cancelReason || cancelPending}
                className="bg-red-500/10 text-red-400 hover:bg-red-500/20 px-5 py-2.5 rounded-xl text-sm font-medium disabled:opacity-40 transition-colors"
              >
                {cancelPending ? 'Cancelling...' : 'Cancel subscription'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
