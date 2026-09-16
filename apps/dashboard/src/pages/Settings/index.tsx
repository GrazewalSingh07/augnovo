import { useState } from 'react';
import { AlertTriangle, X, Building2, User, Palette } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { useSubscription, useResumeSubscription } from '@/hooks/queries';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/hooks/queries/keys';
import Button from '@/components/ui/Button';
import { PROFILE_FIELDS, PASSWORD_FIELDS, CANCEL_REASONS } from '@/constants/settings';
import { useProfileEdit } from './hooks/useProfileEdit';
import { usePasswordChange } from './hooks/usePasswordChange';
import { useSubscriptionCancel } from './hooks/useSubscriptionCancel';
import { useToast } from '@/components/ui/Toast';
import api from '@/services/client';

const ACCENT_PRESETS = ['#7C3AED', '#2563EB', '#059669', '#DC2626', '#D97706', '#DB2777', '#0891B2'];
const inp = 'w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors';

export default function Settings() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const { logout } = useAuthStore();
  const { data: sub } = useSubscription();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const resumeSub = useResumeSubscription();

  const { profile, profileSaving, updateProfile, handleSaveProfile } = useProfileEdit(user);
  const { passwords, passwordSaving, updatePassword, handleChangePassword } = usePasswordChange();

  // Account configuration state
  const [accountType, setAccountType] = useState<'individual' | 'organisation'>(user?.accountType || 'individual');
  const [orgName, setOrgName] = useState(user?.orgName || '');
  const [orgWebsite, setOrgWebsite] = useState(user?.orgWebsite || '');
  const [orgDescription, setOrgDescription] = useState(user?.orgDescription || '');
  const [orgAccentColor, setOrgAccentColor] = useState(user?.orgAccentColor || '#7C3AED');
  const [accountSaving, setAccountSaving] = useState(false);

  const handleSaveAccount = async () => {
    setAccountSaving(true);
    try {
      const { data } = await api.put('/auth/profile', {
        accountType,
        orgName: orgName.trim(),
        orgWebsite: orgWebsite.trim(),
        orgDescription: orgDescription.trim(),
        orgAccentColor,
      });
      setUser(data);
      qc.invalidateQueries({ queryKey: queryKeys.me() });
      toast('Account configuration saved', 'success');
    } catch (err: any) {
      toast(err.response?.data?.message || 'Failed to save', 'error');
    } finally {
      setAccountSaving(false);
    }
  };
  const {
    showCancelModal, setShowCancelModal,
    cancelReason, setCancelReason,
    cancelNote, setCancelNote,
    handleCancel, isPending: cancelPending,
  } = useSubscriptionCancel();

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await api.delete('/auth/account');
      logout();
      navigate('/login', { replace: true });
    } catch {
      setDeleting(false);
    }
  };

  const hasPaidPlan = sub?.plan && !sub.plan.isFree;
  const renewDate = sub?.currentPeriodEnd
    ? new Date(sub.currentPeriodEnd).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null;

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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5 mb-6">
          {PROFILE_FIELDS.map((field) => (
            <div key={field.key} className="flex flex-col gap-2">
              <label className="text-muted text-xs font-medium">{field.label}</label>
              <input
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

      {/* Account Configuration — paid plans only */}
      {hasPaidPlan && <div className="bg-card border border-border rounded-xl p-8">
        <h2 className="text-white text-lg font-bold mb-1">Account Configuration</h2>
        <p className="text-muted text-sm mb-6">Controls how your client portal and shared links appear.</p>

        {/* Account type */}
        <p className="text-muted text-xs font-medium mb-2">Account type</p>
        <div className="grid grid-cols-2 gap-3 mb-6">
          <button
            type="button"
            onClick={() => setAccountType('individual')}
            className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all ${
              accountType === 'individual' ? 'border-accent bg-accent/10' : 'border-border hover:border-muted'
            }`}
          >
            <User size={18} className={accountType === 'individual' ? 'text-accent' : 'text-muted'} />
            <div className="text-left">
              <p className={`text-sm font-medium ${accountType === 'individual' ? 'text-white' : 'text-muted'}`}>Individual</p>
              <p className="text-dim text-xs">Personal projects</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setAccountType('organisation')}
            className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all ${
              accountType === 'organisation' ? 'border-accent bg-accent/10' : 'border-border hover:border-muted'
            }`}
          >
            <Building2 size={18} className={accountType === 'organisation' ? 'text-accent' : 'text-muted'} />
            <div className="text-left">
              <p className={`text-sm font-medium ${accountType === 'organisation' ? 'text-white' : 'text-muted'}`}>Organisation</p>
              <p className="text-dim text-xs">Agency or business</p>
            </div>
          </button>
        </div>

        {/* Org fields — only shown for organisation */}
        {accountType === 'organisation' && (
          <div className="flex flex-col gap-5 mb-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="flex flex-col gap-2">
                <label className="text-muted text-xs font-medium">Company / Agency Name *</label>
                <input value={orgName} onChange={e => setOrgName(e.target.value)} placeholder="Acme Agency" className={inp} />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-muted text-xs font-medium">Website</label>
                <input value={orgWebsite} onChange={e => setOrgWebsite(e.target.value)} placeholder="https://acmeagency.com" className={inp} />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-muted text-xs font-medium">Short Description</label>
              <input value={orgDescription} onChange={e => setOrgDescription(e.target.value)} placeholder="Digital marketing agency specialising in AI-powered chatbots" className={inp} />
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-muted text-xs font-medium">Brand Colour</label>
              <div className="flex items-center gap-2 flex-wrap">
                {ACCENT_PRESETS.map(c => (
                  <button
                    key={c} type="button"
                    onClick={() => setOrgAccentColor(c)}
                    className={`w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 ${orgAccentColor === c ? 'border-white scale-110' : 'border-transparent'}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <div className="flex items-center gap-2 ml-1">
                  <Palette size={14} className="text-muted" />
                  <input type="color" value={orgAccentColor} onChange={e => setOrgAccentColor(e.target.value)} className="w-7 h-7 rounded-full cursor-pointer border-0 bg-transparent" />
                  <span className="text-dim text-xs font-mono">{orgAccentColor}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <Button
            onClick={handleSaveAccount}
            loading={accountSaving}
            disabled={accountType === 'organisation' && !orgName.trim()}
          >
            Save Configuration
          </Button>
        </div>
      </div>}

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
        <p className="text-muted text-sm mb-4">Permanently delete your account and all associated data. This action cannot be undone.</p>
        <button
          onClick={() => { setShowDeleteModal(true); setDeleteConfirm(''); }}
          className="bg-red-500/10 text-red-400 hover:bg-red-500/20 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors"
        >
          Delete Account
        </button>
      </div>

      {/* Delete Account Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-red-500/30 rounded-2xl w-full max-w-[420px] p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-white text-lg font-semibold">Delete Account</h3>
              <button onClick={() => setShowDeleteModal(false)} className="text-muted hover:text-white"><X size={18} /></button>
            </div>
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 mb-5 flex items-start gap-3">
              <AlertTriangle size={16} className="text-red-400 shrink-0 mt-0.5" />
              <p className="text-red-400 text-sm">This permanently deletes your account, all bots, projects, conversations, and data. This cannot be undone.</p>
            </div>
            <p className="text-muted text-sm mb-2">Type <span className="text-white font-mono">DELETE</span> to confirm:</p>
            <input
              type="text"
              value={deleteConfirm}
              onChange={e => setDeleteConfirm(e.target.value)}
              placeholder="DELETE"
              className="w-full bg-surface border border-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-red-500/50 mb-4"
            />
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setShowDeleteModal(false)}>Cancel</Button>
              <button
                onClick={handleDeleteAccount}
                disabled={deleteConfirm !== 'DELETE' || deleting}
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
