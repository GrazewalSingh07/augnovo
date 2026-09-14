import { useState } from 'react';
import { sanitizeText } from '@/utils/sanitize';
import { useNavigate } from 'react-router-dom';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import Button from '@/components/ui/Button';
import { useCreateProject } from '@/hooks/queries';
import { INDUSTRY_OPTIONS } from '@/constants/project';
import type { CreateProjectModalProps } from '../types';
import { ArrowRight, ArrowLeft, User } from 'lucide-react';

const inp = 'w-full bg-input-bg border border-input-border rounded-xl text-[13px] text-white placeholder:text-dim outline-none transition-colors duration-150 focus:border-accent/60 py-3 px-4';

export default function CreateProjectModal({ open, onClose }: CreateProjectModalProps) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState<string>(INDUSTRY_OPTIONS[0]);
  const [clientName, setClientName] = useState('');
  const [wantsInvite, setWantsInvite] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const navigate = useNavigate();
  const createProject = useCreateProject();

  const reset = () => {
    setStep(0); setName(''); setIndustry(INDUSTRY_OPTIONS[0]);
    setClientName(''); setWantsInvite(false);
    setContactName(''); setContactEmail('');
  };

  const handleClose = () => { reset(); onClose(); };

  const handleSubmit = async () => {
    if (!name.trim()) return;
    await createProject.mutateAsync({
      name: name.trim(),
      clientName: clientName.trim() || name.trim(),
      industry,
      ...(wantsInvite && contactEmail.trim() ? {
        contactName: contactName.trim(),
        contactEmail: contactEmail.trim(),
      } : {}),
    });
    handleClose();
    navigate('/projects');
  };

  const industryOptions = INDUSTRY_OPTIONS.map((opt) => ({ value: opt, label: opt }));
  const steps = wantsInvite ? ['Project', 'Invite'] : ['Project'];

  return (
    <Modal open={open} onClose={handleClose} title="New Project" subtitle="Set up your project in seconds.">

      {/* Step indicator — only shown when there are multiple steps */}
      {wantsInvite && (
        <div className="flex items-center gap-2 mb-6 mt-2">
          {steps.map((label, i) => (
            <div key={label} className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                  i < step ? 'bg-accent text-white' : i === step ? 'bg-accent/20 text-accent border border-accent/40' : 'bg-white/5 text-muted'
                }`}>
                  {i < step ? '✓' : i + 1}
                </div>
                <span className={`text-xs ${i === step ? 'text-white font-medium' : 'text-muted'}`}>{label}</span>
              </div>
              {i < steps.length - 1 && <div className="w-8 h-px bg-border" />}
            </div>
          ))}
        </div>
      )}

      {/* Step 0 — Project basics */}
      {step === 0 && (
        <div className="flex flex-col gap-4 mt-2">
          <Input
            label="Project Name *"
            placeholder="e.g. Acme Corp Website Bot"
            value={name}
            onChange={(e) => setName(sanitizeText(e.target.value).slice(0, 40))}
            autoFocus
          />
          <Select
            label="Industry"
            options={industryOptions}
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
          />
          <Input
            label="Client Company Name"
            placeholder="e.g. Acme Corp (optional)"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
          />

          {/* Invite toggle */}
          <label className="flex items-start gap-3 cursor-pointer bg-accent/5 border border-accent/20 rounded-xl px-4 py-3">
            <input
              type="checkbox"
              checked={wantsInvite}
              onChange={e => setWantsInvite(e.target.checked)}
              className="mt-0.5 accent-purple-500"
            />
            <div>
              <p className="text-white text-sm font-medium">Invite client to portal</p>
              <p className="text-muted text-xs mt-0.5">Send them a login link to view analytics, conversations and raise issues.</p>
            </div>
          </label>

          <div className="flex justify-end gap-3 mt-2">
            <Button variant="outline" type="button" onClick={handleClose}>Cancel</Button>
            <Button
              type="button"
              disabled={!name.trim()}
              loading={!wantsInvite && createProject.isPending}
              onClick={() => wantsInvite ? setStep(1) : handleSubmit()}
            >
              {wantsInvite ? <>Next <ArrowRight size={14} /></> : 'Create Project'}
            </Button>
          </div>
        </div>
      )}

      {/* Step 1 — Who to invite (only if wantsInvite) */}
      {step === 1 && wantsInvite && (
        <div className="flex flex-col gap-4 mt-2">
          <div className="flex items-center gap-2 text-accent mb-1">
            <User size={15} />
            <span className="text-xs font-medium uppercase tracking-wider">Who to invite</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Contact Name"
              placeholder="Jane Smith"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
            />
            <Input
              label="Email *"
              placeholder="jane@acme.com"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
          </div>
          <p className="text-dim text-xs">They'll receive a link to set up their password and access their portal.</p>
          <div className="flex justify-between mt-2">
            <Button variant="outline" type="button" onClick={() => setStep(0)}>
              <ArrowLeft size={14} /> Back
            </Button>
            <Button
              type="button"
              loading={createProject.isPending}
              disabled={!contactEmail.trim()}
              onClick={handleSubmit}
            >
              Create & Send Invite
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
