import React from 'react';
import { X } from 'lucide-react';
import type { Microservice } from '../../types/telemetry';
import type { TopologyServiceItem } from '../../api/registry';
import { getAdapterBadge, getServiceHealthKey } from './TopologyLeftPanel';

interface TopologyDetailDrawerProps {
  service: Microservice | null;
  registryItem?: TopologyServiceItem;
  allServices: Microservice[];
  activeIncidentCount: number;
  onClose: () => void;
  onSelectService: (id: string) => void;
}

export const TopologyDetailDrawer: React.FC<TopologyDetailDrawerProps> = ({
  service,
  registryItem,
  allServices,
  activeIncidentCount,
  onClose,
  onSelectService,
}) => {
  if (!service) return null;

  const health = getServiceHealthKey(service);
  const dotClass =
    health === 'critical'
      ? 'bg-[#F2495C]'
      : health === 'warning'
        ? 'bg-[#FF9830]'
        : health === 'healthy'
          ? 'bg-[#73BF69]'
          : 'bg-[#9CA3AF]';

  const statusLabel =
    health === 'critical'
      ? 'Critical'
      : health === 'warning'
        ? 'Warning'
        : health === 'healthy'
          ? 'Healthy'
          : 'Unknown';

  const sinceRaw =
    service.lastSeen ||
    service.lastTelemetryTime ||
    registryItem?.lastSeen ||
    registryItem?.lastTelemetryTime;
  const sinceText = sinceRaw
    ? (() => {
      const d = new Date(sinceRaw);
      return Number.isNaN(d.getTime()) ? sinceRaw : d.toLocaleString();
    })()
    : 'No data';

  const adapter = getAdapterBadge(registryItem, service);
  const capsFromStr = (registryItem?.capabilities || service.capabilities || '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const capsFromBinding =
    registryItem?.recoveryBinding?.allowedActions ||
    service.recoveryBinding?.allowedActions ||
    [];
  const capabilities = Array.from(new Set([...capsFromStr, ...capsFromBinding]));

  const hasFresh = health !== 'unknown' && service.dataStatus === 'fresh';
  const upstream = allServices.filter((s) => (s.dependencies || []).includes(service.id));
  const downstream = (service.dependencies || [])
    .map((depId) => allServices.find((s) => s.id === depId))
    .filter((s): s is Microservice => Boolean(s));

  const renderConnectedRow = (item: Microservice) => {
    const h = getServiceHealthKey(item);
    const d =
      h === 'critical'
        ? 'bg-[#F2495C]'
        : h === 'warning'
          ? 'bg-[#FF9830]'
          : h === 'healthy'
            ? 'bg-[#73BF69]'
            : 'bg-[#9CA3AF]';
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectService(item.id)}
        className="w-full px-2.5 py-1.5 rounded bg-[#121114] hover:bg-[#2A2B2F] border border-[#33353A] flex items-center justify-between text-sm text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${d}`} />
          <span className="truncate">{item.name}</span>
        </span>
        <span className="font-mono text-sm text-[#9CA3AF] shrink-0">
          {h !== 'unknown' && item.dataStatus === 'fresh' ? `${Math.round(item.latency)}ms` : '—'}
        </span>
      </button>
    );
  };

  return (
    <aside className="w-[360px] bg-[#232427] border-l border-[#33353A] flex flex-col shrink-0 font-sans overflow-y-auto">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#33353A] flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#E5E7EB] truncate">{service.name}</h2>
          <div className="flex items-center gap-2 mt-1 text-sm text-[#9CA3AF]">
            <span className="inline-flex items-center gap-1.5 text-[#E5E7EB]">
              <span className={`w-2 h-2 rounded-full ${dotClass}`} />
              <span>{statusLabel}</span>
            </span>
            <span>·</span>
            <span className="font-mono text-sm truncate">{sinceText}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close drawer"
          className="p-1 rounded hover:bg-[#2A2B2F] text-[#9CA3AF] hover:text-[#E5E7EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4 flex-1">
        {/* Adapter & Capabilities */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#9CA3AF]">Adapter</span>
            <span className="font-mono px-1.5 py-0.5 rounded bg-[#121114] border border-[#33353A] text-[#E5E7EB]">
              {adapter}
            </span>
          </div>
          <div>
            <div className="text-sm text-[#9CA3AF] mb-1.5">Capabilities</div>
            {capabilities.length === 0 ? (
              <span className="text-sm text-[#9CA3AF]">No data</span>
            ) : (
              <div className="flex flex-wrap gap-1">
                {capabilities.map((cap) => (
                  <span
                    key={cap}
                    className="font-mono text-sm px-1.5 py-0.5 rounded bg-[#121114] border border-[#33353A] text-[#E5E7EB]"
                  >
                    {cap}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Key Metrics Table */}
        <div className="border-t border-[#33353A] pt-3">
          <div className="text-sm font-medium text-[#9CA3AF] mb-2">Key metrics</div>
          <table className="w-full text-sm border border-[#33353A] rounded overflow-hidden">
            <tbody className="divide-y divide-[#33353A]">
              <tr className="bg-[#121114]">
                <td className="px-3 py-1.5 text-[#9CA3AF]">CPU</td>
                <td className="px-3 py-1.5 text-right font-mono text-[#E5E7EB]">
                  {hasFresh ? `${Math.round(service.cpu)}%` : '—'}
                </td>
              </tr>
              <tr className="bg-[#121114]">
                <td className="px-3 py-1.5 text-[#9CA3AF]">Memory</td>
                <td className="px-3 py-1.5 text-right font-mono text-[#E5E7EB]">
                  {hasFresh ? `${Math.round(service.memory)}%` : '—'}
                </td>
              </tr>
              <tr className="bg-[#121114]">
                <td className="px-3 py-1.5 text-[#9CA3AF]">p95 latency</td>
                <td className="px-3 py-1.5 text-right font-mono text-[#E5E7EB]">
                  {hasFresh ? `${Math.round(service.latency)} ms` : '—'}
                </td>
              </tr>
              <tr className="bg-[#121114]">
                <td className="px-3 py-1.5 text-[#9CA3AF]">Error rate</td>
                <td className="px-3 py-1.5 text-right font-mono text-[#E5E7EB]">
                  {hasFresh ? `${service.errorRate.toFixed(2)}%` : '—'}
                </td>
              </tr>
              <tr className="bg-[#121114]">
                <td className="px-3 py-1.5 text-[#9CA3AF]">RPS</td>
                <td className="px-3 py-1.5 text-right font-mono text-[#E5E7EB]">
                  {hasFresh ? `${Math.round(service.rps)}/s` : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Active Incidents / Insights */}
        <div className="border-t border-[#33353A] pt-3 flex items-center justify-between text-sm">
          <span className="text-[#9CA3AF]">Active incidents / insights</span>
          <span className="font-mono font-medium text-[#E5E7EB]">{activeIncidentCount}</span>
        </div>

        {/* Connected Services */}
        <div className="border-t border-[#33353A] pt-3 space-y-3">
          <div className="text-sm font-medium text-[#9CA3AF]">Connected services</div>

          <div className="space-y-1.5">
            <div className="text-sm text-[#9CA3AF]">Upstream ({upstream.length})</div>
            {upstream.length === 0 ? (
              <div className="text-sm text-[#9CA3AF]">None</div>
            ) : (
              <div className="space-y-1">{upstream.map(renderConnectedRow)}</div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-sm text-[#9CA3AF]">Downstream ({downstream.length})</div>
            {downstream.length === 0 ? (
              <div className="text-sm text-[#9CA3AF]">None</div>
            ) : (
              <div className="space-y-1">{downstream.map(renderConnectedRow)}</div>
            )}
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="p-3 border-t border-[#33353A] flex items-center gap-2">
        <a
          href="#/services"
          className="flex-1 text-center py-1.5 rounded text-sm font-medium bg-[#121114] hover:bg-[#2A2B2F] border border-[#33353A] text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
        >
          Open service
        </a>
        <a
          href="#/incidents"
          className="flex-1 text-center py-1.5 rounded text-sm font-semibold bg-[#3C8BCE] hover:bg-[#4E99D9] text-[#121114] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
        >
          View incidents
        </a>
      </div>
    </aside>
  );
};
