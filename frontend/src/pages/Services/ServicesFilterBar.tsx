import React from 'react';
import { Search } from 'lucide-react';

interface ServicesFilterBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  filterMode: string;
  onFilterModeChange: (value: string) => void;
  filterStatus: string;
  onFilterStatusChange: (value: string) => void;
  filterTier: string;
  onFilterTierChange: (value: string) => void;
  totalCount: number;
}

export const ServicesFilterBar: React.FC<ServicesFilterBarProps> = ({
  searchQuery,
  onSearchChange,
  filterMode,
  onFilterModeChange,
  filterStatus,
  onFilterStatusChange,
  filterTier,
  onFilterTierChange,
  totalCount,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-[#232427] p-3 rounded border border-[#33353A]">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-2.5" />
          <input
            type="text"
            placeholder="Filter by name, ID, owner..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="bg-[#1D1D1F] border border-[#33353A] rounded pl-7 pr-3 py-1.5 text-sm text-[#E5E7EB] placeholder-[#9CA3AF] focus:outline-none focus:border-[#3C8BCE] w-48 sm:w-64"
          />
        </div>

        <select
          value={filterMode}
          onChange={(e) => onFilterModeChange(e.target.value)}
          className="bg-[#1D1D1F] border border-[#33353A] rounded px-2.5 py-1.5 text-sm text-[#E5E7EB] focus:outline-none focus:border-[#3C8BCE]"
        >
          <option value="ALL">All Modes</option>
          <option value="observe">Observe</option>
          <option value="recommend">Recommend</option>
          <option value="auto_remediate">Auto-Remediate</option>
          <option value="ignore">Ignore</option>
        </select>

        <select
          value={filterStatus}
          onChange={(e) => onFilterStatusChange(e.target.value)}
          className="bg-[#1D1D1F] border border-[#33353A] rounded px-2.5 py-1.5 text-sm text-[#E5E7EB] focus:outline-none focus:border-[#3C8BCE]"
        >
          <option value="ALL">All Statuses</option>
          <option value="CONNECTED">Connected</option>
          <option value="UNCONNECTED">Unconnected</option>
          <option value="HEALTHY">Healthy Data</option>
        </select>

        <select
          value={filterTier}
          onChange={(e) => onFilterTierChange(e.target.value)}
          className="bg-[#1D1D1F] border border-[#33353A] rounded px-2.5 py-1.5 text-sm text-[#E5E7EB] focus:outline-none focus:border-[#3C8BCE]"
        >
          <option value="ALL">All Tiers</option>
          <option value="tier-1">Tier 1</option>
          <option value="tier-2">Tier 2</option>
          <option value="tier-3">Tier 3</option>
        </select>
      </div>

      <div className="text-sm text-[#9CA3AF] font-mono">
        Showing <span className="text-[#E5E7EB] font-semibold">{totalCount}</span> services
      </div>
    </div>
  );
};
