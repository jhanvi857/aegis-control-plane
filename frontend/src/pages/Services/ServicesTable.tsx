import React from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Database,
  Edit3,
  HardDrive,
  Layers,
  Server,
  Shield,
  Trash2,
} from 'lucide-react';
import type { MonitoringMode, TopologyServiceItem } from '../../api/registry';

interface ServicesTableProps {
  services: TopologyServiceItem[];
  isOperator: boolean;
  testingId: string | null;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onTestConnection: (svc: TopologyServiceItem) => void;
  onQuickModeChange: (svc: TopologyServiceItem, mode: MonitoringMode) => void;
  onEdit: (svc: TopologyServiceItem) => void;
  onDelete: (id: string, name: string) => void;
}

function getTypeIcon(type?: string) {
  switch (type) {
    case 'database':
      return <Database className="w-3.5 h-3.5 text-[#3C8BCE]" />;
    case 'cache':
      return <HardDrive className="w-3.5 h-3.5 text-[#73BF69]" />;
    case 'queue':
      return <Layers className="w-3.5 h-3.5 text-[#FF9830]" />;
    default:
      return <Server className="w-3.5 h-3.5 text-[#3C8BCE]" />;
  }
}

function getAdapterLabel(svc: TopologyServiceItem): string {
  const exec = svc.recoveryBinding?.executor?.toLowerCase();
  const runtime = svc.recoveryBinding?.runtime?.toLowerCase();
  const srcType = svc.telemetrySource?.type?.toLowerCase();
  if (exec === 'docker' || runtime === 'docker') return 'Docker';
  if (exec === 'webhook') return 'Webhook';
  if (runtime === 'kubernetes' || srcType === 'kubernetes') return 'K8s';
  if (srcType === 'agent_push') return 'Agent';
  return 'unknown';
}

function getCapabilities(svc: TopologyServiceItem): string[] {
  const fromStr = svc.capabilities
    ? svc.capabilities.split(',').map((c) => c.trim()).filter(Boolean)
    : [];
  const fromBinding = svc.recoveryBinding?.allowedActions || [];
  return Array.from(new Set([...fromStr, ...fromBinding]));
}

export const ServicesTable: React.FC<ServicesTableProps> = ({
  services,
  isOperator,
  testingId,
  currentPage,
  totalPages,
  onPageChange,
  onTestConnection,
  onQuickModeChange,
  onEdit,
  onDelete,
}) => {
  return (
    <div className="bg-[#232427] border border-[#33353A] rounded overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-[#E5E7EB] divide-y divide-[#33353A]">
          <thead className="bg-[#1D1D1F] text-xs font-medium text-[#9CA3AF] select-none">
            <tr>
              <th className="px-4 py-2.5 font-medium">Service</th>
              <th className="px-3 py-2.5 font-medium">Namespace</th>
              <th className="px-3 py-2.5 font-medium">Tier</th>
              <th className="px-3 py-2.5 font-medium">Adapter</th>
              <th className="px-3 py-2.5 font-medium">Capabilities</th>
              <th className="px-3 py-2.5 font-medium">Last seen</th>
              <th className="px-3 py-2.5 font-medium">Freshness</th>
              <th className="px-3 py-2.5 font-medium">Mode</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 font-medium">Recovery binding</th>
              <th className="px-4 py-2.5 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#33353A]">
            {services.map((svc) => {
              const isAuto = svc.monitoringMode === 'auto_remediate';
              const isRec = svc.monitoringMode === 'recommend';
              const isIgn = svc.monitoringMode === 'ignore';
              const adapter = getAdapterLabel(svc);
              const caps = getCapabilities(svc);

              return (
                <tr key={svc.id} className="hover:bg-[#2A2B2F] transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center space-x-2.5">
                      <div className="p-1.5 rounded bg-[#1D1D1F] border border-[#33353A] shrink-0">
                        {getTypeIcon(svc.type)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#E5E7EB] truncate">{svc.name}</div>
                        <div className="font-mono text-xs text-[#9CA3AF] truncate">{svc.id}</div>
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-3 font-mono text-[13px] text-[#9CA3AF]">
                    {svc.namespace || 'default'}
                  </td>

                  <td className="px-3 py-3">
                    <span className="font-mono uppercase text-xs px-1.5 py-0.5 rounded bg-[#1D1D1F] border border-[#33353A] text-[#E5E7EB]">
                      {svc.tier || 'tier-2'}
                    </span>
                  </td>

                  <td className="px-3 py-3">
                    <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#1D1D1F] border border-[#33353A] text-[#E5E7EB]">
                      {adapter}
                    </span>
                  </td>

                  <td className="px-3 py-3">
                    {caps.length === 0 ? (
                      <span className="font-mono text-xs text-[#9CA3AF]">unknown</span>
                    ) : (
                      <div className="flex flex-wrap gap-1 max-w-[180px]">
                        {caps.map((cap) => (
                          <span
                            key={cap}
                            className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-[#1D1D1F] border border-[#33353A] text-[#9CA3AF]"
                          >
                            {cap}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>

                  <td className="px-3 py-3 font-mono text-[13px] text-[#9CA3AF]">
                    {svc.lastSeen || svc.lastTelemetryTime
                      ? new Date(svc.lastSeen || svc.lastTelemetryTime || '').toLocaleString()
                      : 'unknown'}
                  </td>

                  <td className="px-3 py-3">
                    <span
                      className={`text-xs font-semibold font-mono ${
                        svc.dataStatus === 'fresh'
                          ? 'text-[#73BF69]'
                          : svc.dataStatus === 'stale'
                          ? 'text-[#FF9830]'
                          : 'text-[#9CA3AF]'
                      }`}
                    >
                      {svc.dataStatus || 'unknown'}
                    </span>
                  </td>

                  <td className="px-3 py-3">
                    <select
                      disabled={!isOperator}
                      value={svc.monitoringMode || 'observe'}
                      onChange={(e) => onQuickModeChange(svc, e.target.value as MonitoringMode)}
                      className={`rounded px-2 py-1 text-[13px] font-semibold border bg-[#1D1D1F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
                        isAuto
                          ? 'border-[#73BF69]/60 text-[#73BF69]'
                          : isRec
                          ? 'border-[#FF9830]/60 text-[#FF9830]'
                          : isIgn
                          ? 'border-[#33353A] text-[#9CA3AF]'
                          : 'border-[#3C8BCE]/60 text-[#3C8BCE]'
                      }`}
                    >
                      <option value="observe">Observe</option>
                      <option value="recommend">Recommend</option>
                      <option value="auto_remediate" disabled={!svc.recoveryBinding}>
                        Auto-Remediate {!svc.recoveryBinding ? '(Requires Binding)' : ''}
                      </option>
                      <option value="ignore">Ignore</option>
                    </select>
                  </td>

                  <td className="px-3 py-2.5">
                    {svc.status === 'unknown' || svc.status === 'no_data' || svc.status === 'unconnected' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF]">
                        <span className="w-2 h-2 rounded-full bg-[#9CA3AF]" />
                        <span>{svc.status === 'unknown' ? 'Unknown' : 'No data'}</span>
                      </span>
                    ) : svc.status === 'offline' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF]">
                        <span className="w-2 h-2 rounded-full bg-[#9CA3AF]" />
                        <span>Offline</span>
                      </span>
                    ) : svc.status === 'critical' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#E5E7EB]">
                        <span className="w-2 h-2 rounded-full bg-[#F2495C]" />
                        <span>Critical</span>
                      </span>
                    ) : svc.status === 'degraded' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#E5E7EB]">
                        <span className="w-2 h-2 rounded-full bg-[#FF9830]" />
                        <span>Degraded</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#E5E7EB]">
                        <span className="w-2 h-2 rounded-full bg-[#73BF69]" />
                        <span>Healthy</span>
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-3">
                    {svc.recoveryBinding ? (
                      <div className="flex items-center space-x-1 text-[#73BF69] text-[13px]">
                        <Shield className="w-3.5 h-3.5 shrink-0" />
                        <span
                          className="font-mono text-xs truncate max-w-28"
                          title={`${svc.recoveryBinding.runtime}: ${svc.recoveryBinding.target}`}
                        >
                          {svc.recoveryBinding.target}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[#9CA3AF] text-xs">Observe-only</span>
                    )}
                  </td>

                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end space-x-1">
                      <button
                        type="button"
                        onClick={() => onTestConnection(svc)}
                        disabled={testingId === svc.id}
                        className="p-1.5 rounded hover:bg-[#33353A] text-[#9CA3AF] hover:text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                        title="Test telemetry source connection"
                      >
                        <Activity
                          className={`w-3.5 h-3.5 ${testingId === svc.id ? 'animate-spin text-[#3C8BCE]' : ''}`}
                        />
                      </button>

                      {isOperator && (
                        <button
                          type="button"
                          onClick={() => onEdit(svc)}
                          className="p-1.5 rounded hover:bg-[#33353A] text-[#9CA3AF] hover:text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                          title="Edit service details"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isOperator && (
                        <button
                          type="button"
                          onClick={() => onDelete(svc.id, svc.name)}
                          className="p-1.5 rounded hover:bg-[#232427] text-[#9CA3AF] hover:text-[#F2495C] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                          title="Remove service"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="px-4 py-3 bg-[#1D1D1F] border-t border-[#33353A] flex items-center justify-between text-xs text-[#9CA3AF]">
          <div>
            Page <span className="font-mono font-semibold text-[#E5E7EB]">{currentPage}</span> of{' '}
            <span className="font-mono font-semibold text-[#E5E7EB]">{totalPages}</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <button
              disabled={currentPage <= 1}
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              className="p-1 rounded bg-[#232427] border border-[#33353A] disabled:opacity-40 hover:text-[#E5E7EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              className="p-1 rounded bg-[#232427] border border-[#33353A] disabled:opacity-40 hover:text-[#E5E7EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
