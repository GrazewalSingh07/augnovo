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

export default function CreateProjectModal({ open, onClose }: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState<string>(INDUSTRY_OPTIONS[0]);
  const [clientName, setClientName] = useState('');
  const navigate = useNavigate();
  const createProject = useCreateProject();

  const reset = () => { setName(''); setIndustry(INDUSTRY_OPTIONS[0]); setClientName(''); };
  const handleClose = () => { reset(); onClose(); };

  const handleSubmit = async () => {
    if (!name.trim()) return;
    await createProject.mutateAsync({
      name: name.trim(),
      clientName: clientName.trim() || name.trim(),
      industry,
    });
    handleClose();
    navigate('/projects');
  };

  const industryOptions = INDUSTRY_OPTIONS.map((opt) => ({ value: opt, label: opt }));

  return (
    <Modal open={open} onClose={handleClose} title="New Project" subtitle="Set up your project in seconds.">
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
        <div className="flex justify-end gap-3 mt-2">
          <Button variant="outline" type="button" onClick={handleClose}>Cancel</Button>
          <Button
            type="button"
            disabled={!name.trim()}
            loading={createProject.isPending}
            onClick={handleSubmit}
          >
            Create Project
          </Button>
        </div>
      </div>
    </Modal>
  );
}
