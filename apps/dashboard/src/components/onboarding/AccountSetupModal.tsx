import { useState } from 'react';
import { Building2, User, ArrowRight, X, Palette } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/hooks/queries/keys';
import api from '@/services/client';

const ACCENT_PRESETS = ['#7C3AED', '#2563EB', '#059669', '#DC2626', '#D97706', '#DB2777', '#0891B2'];

const inp = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-accent/60 placeholder:text-white/25 transition-colors';

interface Props {
  onDone: () => void;
}

export default function AccountSetupModal({ onDone }: Props) {
  const qc = useQueryClient();
  const [step, setStep] = useState<'type' | 'org'>('type');
  const [type, setType] = useState<'individual' | 'organisation'>('individual');
  const [orgName, setOrgName] = useState('');
  const [orgWebsite, setOrgWebsite] = useState('');
  const [orgDescription, setOrgDescription] = useState('');
  const [orgAccentColor, setOrgAccentColor] = useState('#7C3AED');
  const [saving, setSaving] = useState(false);

  const finishSetup = async (payload: Record<string, string>) => {
    setSaving(true);
    try {
      await api.post('/auth/profile-setup', payload);
      qc.invalidateQueries({ queryKey: queryKeys.me() }); // background sync
    } catch (e) {
      console.error('[profile-setup]', e);
    }
    setSaving(false);
    onDone(); // parent sets setupDismissed=true → modal gone immediately
  };

  // X button — close immediately, fire API in background (don't block UX)
  const handleClose = () => {
    onDone();
    api.post('/auth/profile-setup', { accountType: 'individual' })
      .then(() => qc.invalidateQueries({ queryKey: queryKeys.me() }))
      .catch(() => {});
  };

  const handleSkip = () => finishSetup({ accountType: 'individual' });

  const handleTypeNext = () => {
    if (type === 'individual') {
      finishSetup({ accountType: 'individual' });
    } else {
      setStep('org');
    }
  };

  const handleOrgSave = () => finishSetup({
    accountType: 'organisation',
    orgName: orgName.trim(),
    orgWebsite: orgWebsite.trim(),
    orgDescription: orgDescription.trim(),
    orgAccentColor,
  });

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-[#111122] border border-white/10 rounded-2xl w-full max-w-[480px] p-7 shadow-2xl">

        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h2 className="text-white text-xl font-bold">Set up your account</h2>
            <p className="text-muted text-sm mt-1">Takes 30 seconds. You can update this anytime in settings.</p>
          </div>
          <button onClick={handleClose} className="text-white/30 hover:text-white mt-0.5 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Step: type selection */}
        {step === 'type' && (
          <div>
            <p className="text-white/60 text-sm mb-4">Are you setting this up for yourself or for a company / agency?</p>
            <div className="grid grid-cols-2 gap-3 mb-6">
              <button
                onClick={() => setType('individual')}
                className={`flex flex-col items-center gap-3 p-5 rounded-xl border-2 transition-all ${
                  type === 'individual' ? 'border-accent bg-accent/10' : 'border-white/10 hover:border-white/20'
                }`}
              >
                <User size={24} className={type === 'individual' ? 'text-accent' : 'text-white/40'} />
                <div>
                  <p className={`font-semibold text-sm ${type === 'individual' ? 'text-white' : 'text-white/60'}`}>Individual</p>
                  <p className="text-white/30 text-xs mt-0.5">Personal projects</p>
                </div>
              </button>
              <button
                onClick={() => setType('organisation')}
                className={`flex flex-col items-center gap-3 p-5 rounded-xl border-2 transition-all ${
                  type === 'organisation' ? 'border-accent bg-accent/10' : 'border-white/10 hover:border-white/20'
                }`}
              >
                <Building2 size={24} className={type === 'organisation' ? 'text-accent' : 'text-white/40'} />
                <div>
                  <p className={`font-semibold text-sm ${type === 'organisation' ? 'text-white' : 'text-white/60'}`}>Organisation</p>
                  <p className="text-white/30 text-xs mt-0.5">Agency or business</p>
                </div>
              </button>
            </div>
            <div className="flex justify-between items-center">
              <button onClick={handleSkip} disabled={saving} className="text-white/30 hover:text-white text-sm transition-colors">
                Skip for now
              </button>
              <button
                onClick={handleTypeNext}
                disabled={saving}
                className="flex items-center gap-2 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 disabled:opacity-50 text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-colors"
              >
                {type === 'individual' ? (saving ? 'Saving...' : 'Continue') : 'Next'}
                {type === 'organisation' && <ArrowRight size={14} />}
              </button>
            </div>
          </div>
        )}

        {/* Step: org details */}
        {step === 'org' && (
          <div>
            <p className="text-white/60 text-sm mb-4">This branding will appear on your client portal and shared links.</p>
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-white/50 text-xs block mb-1.5">Company / Agency Name *</label>
                <input maxLength={200} value={orgName} onChange={e => setOrgName(e.target.value)} placeholder="Acme Agency" className={inp} autoFocus />
              </div>
              <div>
                <label className="text-white/50 text-xs block mb-1.5">Website</label>
                <input maxLength={200} value={orgWebsite} onChange={e => setOrgWebsite(e.target.value)} placeholder="https://acmeagency.com" className={inp} />
              </div>
              <div>
                <label className="text-white/50 text-xs block mb-1.5">Short Description</label>
                <input maxLength={200} value={orgDescription} onChange={e => setOrgDescription(e.target.value)} placeholder="Digital marketing agency specialising in AI-powered chatbots" className={inp} />
              </div>
              <div>
                <label className="text-white/50 text-xs block mb-2">Brand Colour</label>
                <div className="flex items-center gap-2 flex-wrap">
                  {ACCENT_PRESETS.map(c => (
                    <button key={c} onClick={() => setOrgAccentColor(c)}
                      className={`w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 ${orgAccentColor === c ? 'border-white scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <div className="flex items-center gap-2 ml-1">
                    <Palette size={14} className="text-white/30" />
                    <input type="color" value={orgAccentColor} onChange={e => setOrgAccentColor(e.target.value)} className="w-7 h-7 rounded-full cursor-pointer border-0 bg-transparent" />
                    <span className="text-white/40 text-xs font-mono">{orgAccentColor}</span>
                  </div>
                </div>
                <p className="text-white/20 text-xs mt-2">You can upload your logo later in Account Settings.</p>
              </div>
            </div>
            <div className="flex justify-between items-center mt-6">
              <button onClick={() => setStep('type')} className="text-white/30 hover:text-white text-sm transition-colors">
                ← Back
              </button>
              <div className="flex items-center gap-3">
                <button onClick={handleSkip} disabled={saving} className="text-white/30 hover:text-white text-sm transition-colors">
                  Skip
                </button>
                <button
                  onClick={handleOrgSave}
                  disabled={saving || !orgName.trim()}
                  className="bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 disabled:opacity-50 text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-colors"
                >
                  {saving ? 'Saving...' : 'Save & Continue'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
