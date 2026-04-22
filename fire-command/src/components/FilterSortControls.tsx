import React from 'react';
import { Filter, SortAsc, SortDesc } from 'lucide-react';

interface FilterSortControlsProps {
  onFilterChange: (value: string) => void;
  onSortChange: (field: string) => void;
  onOrderChange: () => void;
  filterOptions: { label: string; value: string }[];
  sortOptions: { label: string; value: string }[];
  currentFilter: string;
  currentSort: string;
  currentOrder: 'asc' | 'desc';
}

export default function FilterSortControls({
  onFilterChange,
  onSortChange,
  onOrderChange,
  filterOptions,
  sortOptions,
  currentFilter,
  currentSort,
  currentOrder,
}: FilterSortControlsProps) {
  return (
    <div className="flex flex-wrap items-center gap-4 bg-surface p-4 rounded-xl border border-surface-high mb-6">
      <div className="flex items-center gap-2">
        <Filter className="w-4 h-4 text-on-surface-variant" />
        <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Filter:</span>
        <select
          value={currentFilter}
          onChange={(e) => onFilterChange(e.target.value)}
          className="bg-surface-high text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded-md border border-white/5 focus:outline-none focus:border-primary transition-colors"
        >
          <option value="all">All Statuses</option>
          {filterOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2">
        <SortAsc className="w-4 h-4 text-on-surface-variant" />
        <span className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant">Sort By:</span>
        <select
          value={currentSort}
          onChange={(e) => onSortChange(e.target.value)}
          className="bg-surface-high text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded-md border border-white/5 focus:outline-none focus:border-primary transition-colors"
        >
          {sortOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          onClick={onOrderChange}
          className="p-1.5 bg-surface-high rounded-md border border-white/5 hover:bg-primary/10 hover:text-primary transition-colors"
          title={currentOrder === 'asc' ? 'Sort Ascending' : 'Sort Descending'}
        >
          {currentOrder === 'asc' ? <SortAsc className="w-4 h-4" /> : <SortDesc className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
