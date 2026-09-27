import { LayoutGrid, List } from 'lucide-react';

interface ViewToggleProps {
  view: 'grid' | 'list';
  onChange: (view: 'grid' | 'list') => void;
}

export default function ViewToggle({ view, onChange }: ViewToggleProps) {
  return (
    <div className="flex items-center border border-input-border rounded-xl overflow-hidden">
      <button
        onClick={() => onChange('grid')}
        className={`p-2.5 transition-colors ${view === 'grid' ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white' : 'bg-input-bg text-muted hover:text-white'}`}
      >
        <LayoutGrid size={16} />
      </button>
      <button
        onClick={() => onChange('list')}
        className={`p-2.5 transition-colors ${view === 'list' ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white' : 'bg-input-bg text-muted hover:text-white'}`}
      >
        <List size={16} />
      </button>
    </div>
  );
}
