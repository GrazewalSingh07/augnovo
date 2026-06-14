import SearchInput from '@/components/ui/SearchInput';
import Select from '@/components/ui/Select';
import ViewToggle from '@/components/ui/ViewToggle';
import { STATUS_OPTIONS, SORT_OPTIONS } from '@/constants/project';

interface ProjectFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  status: string;
  onStatusChange: (value: string) => void;
  sort: string;
  onSortChange: (value: string) => void;
  view: 'grid' | 'list';
  onViewChange: (view: 'grid' | 'list') => void;
}

export default function ProjectFilters({
  search, onSearchChange,
  status, onStatusChange,
  sort, onSortChange,
  view, onViewChange,
}: ProjectFiltersProps) {
  return (
    <div className="flex items-center gap-4 flex-wrap">
      <SearchInput
        value={search}
        onChange={onSearchChange}
        placeholder="Search projects..."
        className="flex-1 min-w-[250px]"
      />
      <Select
        options={STATUS_OPTIONS}
        value={status}
        onChange={(e) => onStatusChange(e.target.value)}
      />
      <Select
        options={SORT_OPTIONS}
        value={sort}
        onChange={(e) => onSortChange(e.target.value)}
      />
      <ViewToggle view={view} onChange={onViewChange} />
    </div>
  );
}
