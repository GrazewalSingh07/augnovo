import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Select from '@/components/ui/Select';
import Button from '@/components/ui/Button';
import { useCreateProject } from '@/hooks/queries';
import { INDUSTRY_OPTIONS } from '@/constants/project';

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
}

export default function CreateProjectModal({ open, onClose }: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState(INDUSTRY_OPTIONS[0]);
  const navigate = useNavigate();
  const createProject = useCreateProject();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const project = await createProject.mutateAsync({
      name: name.trim(),
      clientName: name.trim(),
      industry,
    });
    onClose();
    setName('');
    navigate(`/projects`);
  };

  const industryOptions = INDUSTRY_OPTIONS.map((opt) => ({ value: opt, label: opt }));

  return (
    <Modal open={open} onClose={onClose} title="Create New Project" subtitle="A project is the control center for one client or website.">
      <form onSubmit={handleSubmit} className="flex flex-col gap-5 mt-4">
        <Input
          label="PROJECT NAME"
          placeholder="e.g. Ascendion"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Select
          label="INDUSTRY"
          options={industryOptions}
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
        />
        <div className="flex justify-end gap-3 mt-2">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={createProject.isPending} disabled={!name.trim()}>
            Create Project
          </Button>
        </div>
      </form>
    </Modal>
  );
}
