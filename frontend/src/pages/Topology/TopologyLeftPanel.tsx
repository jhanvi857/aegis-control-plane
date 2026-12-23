import React from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { Microservice } from '../../types/telemetry';
import type { TopologyServiceItem } from '../../api/registry';

export type LeftPanelSort = 'health' | 'name' | 'eta';

interface TopologyLeftPanelProps {
  services: Microservice[];
  registryMap: Record<string, TopologyServiceItem>;
  etaMap: Record<string, number>;
  selectedId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  sortBy: LeftPanelSort;
  onSortChange: (sort: LeftPanelSort) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectService: (id: string) => void;
}

export function getServiceHealthKey(svc: Microservice): 'healthy' | 'warning' | 'critical' | 'unknown' {
  const isUnknown =
    svc.status === 'unknown' ||
    svc.status === 'stale' ||
    svc.status === 'offline' ||
    svc.status === 'failed' ||
    svc.dataStatus === 'stale' ||
    svc.dataStatus === 'unknown';
  if (isUnknown) return 'unknown';
  if (svc.status === 'critical') return 'critical';
  if (svc.status === 'degraded') return 'warning';
  return 'healthy';
}

export function getAdapterBadge(reg?: TopologyServiceItem, svc?: Microservice): string {
  const exec = (reg?.recoveryBinding?.executor || svc?.recoveryBinding?.executor || '').toLowerCase();
  const runtime = (reg?.recoveryBinding?.runtime || svc?.recoveryBinding?.runtime || '').toLowerCase();
  const srcType = (reg?.telemetrySource?.type || '').toLowerCase();
  if (exec === 'docker' || runtime === 'docker') return 'Docker';
  if (exec === 'webhook') return 'Webhook';
  if (runtime === 'kubernetes' || srcType === 'kubernetes') return 'K8s';
  if (srcType === 'agent_push') return 'Agent';
  return '—';
}

export const TopologyLeftPanel: React.FC<TopologyLeftPanelProps> = ({
  services,
  registryMap,
  etaMap,
  selectedId,
  searchQuery,
  onSearchChange,
  sortBy,
  onSortChange,
  collapsed,
  onToggleCollapse,
  onSelectService,
}) => {
  if (collapsed) {
    return (
      <div className="w-10 bg-[#232427] border-r border-[#33353A] flex flex-col items-center py-2 shrink-0">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand entity list"
          className="p-1.5 rounded hover:bg-[#2A2B2F] text-[#9CA3AF] hover:text-[#E5E7EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <aside className="w-[320px] bg-[#232427] border-r border-[#33353A] flex flex-col shrink-0 font-sans">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#33353A] flex items-center justify-between">
        <span className="text-[13px] font-medium text-[#E5E7EB] font-mono">
          {services.length} {services.length === 1 ? 'result' : 'results'}
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse panel"
          className="p-1 rounded hover:bg-[#2A2B2F] text-[#9CA3AF] hover:text-[#E5E7EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Search + Sort */}
      <div className="p-3 border-b border-[#33353A] space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search services..."
            className="w-full bg-[#1D1D1F] border border-[#33353A] rounded pl-8 pr-3 py-1.5 text-[13px] text-[#E5E7EB] placeholder-[#9CA3AF] focus:outline-none focus:border-[#3C8BCE]"
          />
        </div>

        <div className="flex items-center justify-between text-[13px] text-[#9CA3AF]">
          <span>Sort by</span>
          <select
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as LeftPanelSort)}
            className="bg-[#1D1D1F] border border-[#33353A] rounded px-2.5 py-1 text-[13px] text-[#E5E7EB] focus:outline-none focus:border-[#3C8BCE]"
          >
            <option value="health">Health</option>
            <option value="name">Name</option>
            <option value="eta">ETA</option>
          </select>
        </div>
      </div>

      {/* Service Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#33353A]">
        {services.length === 0 ? (
          <div className="p-4 text-xs text-[#9CA3AF] text-center">No matching services</div>
        ) : (
          services.map((svc) => {
            const health = getServiceHealthKey(svc);
            const dotClass =
              health === 'critical'
                ? 'bg-[#F2495C]'
                : health === 'warning'
                ? 'bg-[#FF9830]'
                : health === 'healthy'
                ? 'bg-[#73BF69]'
                : 'bg-[#9CA3AF]';

            const reg = registryMap[svc.id];
            const ns = reg?.namespace || svc.resourceAttributes?.['service.namespace'];
            const subtitle = ns ? `${svc.type} · ${ns}` : svc.type;
            const badge = getAdapterBadge(reg, svc);
            const isSelected = selectedId === svc.id;
            const eta = etaMap[svc.id];

            return (
              <button
                key={svc.id}
                type="button"
                onClick={() => onSelectService(svc.id)}
                className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
                  isSelected
                    ? 'bg-[#2A2B2F] border-l-2 border-l-[#3C8BCE]'
                    : 'hover:bg-[#2A2B2F]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`} />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#E5E7EB] truncate">{svc.name}</div>
                    <div className="text-xs text-[#9CA3AF] truncate">{subtitle}</div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {typeof eta === 'number' && eta >= 0 && (
                    <span className="font-mono text-xs text-[#FF9830]">{eta}s</span>
                  )}
                  <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#1D1D1F] border border-[#33353A] text-[#9CA3AF]">
                    {badge}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
