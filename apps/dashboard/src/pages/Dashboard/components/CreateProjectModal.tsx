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
import { ArrowRight, ArrowLeft, Building2, User, Globe, FileText } from 'lucide-react';

const STEPS = ['Project', 'Client', 'Details'];

const inp = 'w-full bg-input-bg border border-input-border rounded-xl text-[13px] text-white placeholder:text-dim outline-none transition-colors duration-150 focus:border-accent/60 py-3 px-4';

export default function CreateProjectModal({ open, onClose }: CreateProjectModalProps) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState<string>(INDUSTRY_OPTIONS[0]);
  const [clientName, setClientName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [brief, setBrief] = useState('');
  const navigate = useNavigate();
  const createProject = useCreateProject();

  const reset = () => {
    setStep(0); setName(''); setIndustry(INDUSTRY_OPTIONS[0]);
    setClientName(''); setContactName(''); setContactEmail('');
    setWebsite(''); setLogoUrl(''); setBrief('');
  };

  const handleClose = () => { reset(); onClose(); };

  const handleSubmit = async () => {
    if (!name.trim()) return;
    await createProject.mutateAsync({
      name: name.trim(),
      clientName: clientName.trim() || name.trim(),
      contactName: contactName.trim(),
      contactEmail: contactEmail.trim(),
      industry,
      website: website.trim(),
      logoUrl: logoUrl.trim(),
      brief: brief.trim(),
    });
    handleClose();
    navigate('/projects');
  };

  const industryOptions = INDUSTRY_OPTIONS.map((opt) => ({ value: opt, label: opt }));

  return (
    <Modal open={open} onClose={handleClose} title="New Project" subtitle="Set up your project and client details.">
      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-6 mt-2">
        {STEPS.map((label, i) => (
          <div key={label} className="flex items-center gap-2">
            <div className={`flex items-center gap-1.5`}>
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                i < step ? 'bg-accent text-white' : i === step ? 'bg-accent/20 text-accent border border-accent/40' : 'bg-white/5 text-muted'
              }`}>
                {i < step ? '✓' : i + 1}
              </div>
              <span className={`text-xs ${i === step ? 'text-white font-medium' : 'text-muted'}`}>{label}</span>
            </div>
            {i < STEPS.length - 1 && <div className="w-8 h-px bg-border" />}
          </div>
        ))}
      </div>

      {/* Step 0 — Project basics */}
      {step === 0 && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 text-accent mb-1">
            <Building2 size={15} />
            <span className="text-xs font-medium uppercase tracking-wider">Project info</span>
          </div>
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
          <div className="flex justify-end gap-3 mt-2">
            <Button variant="outline" type="button" onClick={handleClose}>Cancel</Button>
            <Button type="button" disabled={!name.trim()} onClick={() => setStep(1)}>
              Next <ArrowRight size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* Step 1 — Client contact */}
      {step === 1 && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 text-accent mb-1">
            <User size={15} />
            <span className="text-xs font-medium uppercase tracking-wider">Client contact</span>
          </div>
          <Input
            label="Client Company Name"
            placeholder="e.g. Acme Corp"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Contact Person Name"
              placeholder="e.g. Jane Smith"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
            />
            <Input
              label="Contact Email"
              placeholder="jane@acme.com"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
          </div>
          <div className="flex justify-between mt-2">
            <Button variant="outline" type="button" onClick={() => setStep(0)}>
              <ArrowLeft size={14} /> Back
            </Button>
            <Button type="button" onClick={() => setStep(2)}>
              Next <ArrowRight size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* Step 2 — Details & brief */}
      {step === 2 && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 text-accent mb-1">
            <FileText size={15} />
            <span className="text-xs font-medium uppercase tracking-wider">Details</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted block mb-1.5">Website URL</label>
              <input value={website} onChange={e => setWebsite(e.target.value)} placeholder="https://acme.com" className={inp} />
            </div>
            <div>
              <label className="text-xs font-medium text-muted block mb-1.5">Logo URL</label>
              <input value={logoUrl} onChange={e => setLogoUrl(e.target.value)} placeholder="https://acme.com/logo.png" className={inp} />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-muted block mb-1.5">Project Brief / Notes</label>
            <textarea
              value={brief}
              onChange={e => setBrief(e.target.value)}
              rows={3}
              placeholder="What is this bot for? Any specific goals or requirements..."
              className={inp + ' resize-none'}
            />
          </div>
          <p className="text-dim text-xs -mt-1">All fields on this step are optional — you can fill them in later.</p>
          <div className="flex justify-between mt-2">
            <Button variant="outline" type="button" onClick={() => setStep(1)}>
              <ArrowLeft size={14} /> Back
            </Button>
            <Button type="button" loading={createProject.isPending} onClick={handleSubmit}>
              Create Project
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
