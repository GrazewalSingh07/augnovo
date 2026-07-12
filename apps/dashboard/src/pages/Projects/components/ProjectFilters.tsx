import SearchInput from '@/components/ui/SearchInput';
import Select from '@/components/ui/Select';
import ViewToggle from '@/components/ui/ViewToggle';
import { STATUS_OPTIONS, SORT_OPTIONS } from '@/constants/project';
import type { ProjectFiltersProps } from '../types';

export default function ProjectFilters({
  search, onSearchChange,
  status, onStatusChange,
  sort, onSortChange,
  view, onViewChange,
}: ProjectFiltersProps) {
  return (
    <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-4">
      <SearchInput
        value={search}
        onChange={onSearchChange}
        placeholder="Search projects..."
        className="w-full md:flex-1 md:min-w-[250px]"
      />
      <div className="flex items-center gap-2 md:gap-3 flex-wrap">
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
    </div>
  );
}
