import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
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
      return <Database className="w-3.5 h-3.5 text-[#38BDF8]" />;
    case 'cache':
      return <HardDrive className="w-3.5 h-3.5 text-[#22C55E]" />;
    case 'queue':
      return <Layers className="w-3.5 h-3.5 text-[#F59E0B]" />;
    default:
      return <Server className="w-3.5 h-3.5 text-[#38BDF8]" />;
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
    <div className="bg-[#121722] border border-[#1E2635] rounded overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-[#E6EDF7] divide-y divide-[#1E2635]">
          <thead className="bg-[#0B0E14] text-[11px] font-semibold text-[#8B97AB] uppercase tracking-wider select-none">
            <tr>
              <th className="px-4 py-3">Workload Name &amp; ID</th>
              <th className="px-3 py-3">Namespace</th>
              <th className="px-3 py-3">Tier</th>
              <th className="px-3 py-3">Adapter</th>
              <th className="px-3 py-3">Capabilities</th>
              <th className="px-3 py-3">Last Seen</th>
              <th className="px-3 py-3">Freshness</th>
              <th className="px-3 py-3">Monitoring Mode</th>
              <th className="px-3 py-3">Health &amp; Status</th>
              <th className="px-3 py-3">Recovery Binding</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E2635]">
            {services.map((svc) => {
              const isAuto = svc.monitoringMode === 'auto_remediate';
              const isRec = svc.monitoringMode === 'recommend';
              const isIgn = svc.monitoringMode === 'ignore';
              const adapter = getAdapterLabel(svc);
              const caps = getCapabilities(svc);

              return (
                <tr key={svc.id} className="hover:bg-[#181F2E] transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center space-x-2.5">
                      <div className="p-1.5 rounded bg-[#0B0E14] border border-[#1E2635] shrink-0">
                        {getTypeIcon(svc.type)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#E6EDF7] truncate">{svc.name}</div>
                        <div className="font-mono text-[10px] text-[#8B97AB] truncate">{svc.id}</div>
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-3 font-mono text-[11px] text-[#8B97AB]">
                    {svc.namespace || 'default'}
                  </td>

                  <td className="px-3 py-3">
                    <span className="font-mono uppercase text-[10px] px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#1E2635] text-[#E6EDF7]">
                      {svc.tier || 'tier-2'}
                    </span>
                  </td>

                  <td className="px-3 py-3">
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#1E2635] text-[#E6EDF7]">
                      {adapter}
                    </span>
                  </td>

                  <td className="px-3 py-3">
                    {caps.length === 0 ? (
                      <span className="font-mono text-[10px] text-[#8B97AB]">unknown</span>
                    ) : (
                      <div className="flex flex-wrap gap-1 max-w-[180px]">
                        {caps.map((cap) => (
                          <span
                            key={cap}
                            className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#1E2635] text-[#8B97AB]"
                          >
                            {cap}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>

                  <td className="px-3 py-3 font-mono text-[11px] text-[#8B97AB]">
                    {svc.lastSeen || svc.lastTelemetryTime
                      ? new Date(svc.lastSeen || svc.lastTelemetryTime || '').toLocaleString()
                      : 'unknown'}
                  </td>

                  <td className="px-3 py-3">
                    <span
                      className={`text-[10px] font-semibold font-mono ${
                        svc.dataStatus === 'fresh'
                          ? 'text-[#22C55E]'
                          : svc.dataStatus === 'stale'
                          ? 'text-[#F59E0B]'
                          : 'text-[#8B97AB]'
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
                      className={`rounded px-2 py-1 text-[11px] font-semibold border bg-[#0B0E14] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                        isAuto
                          ? 'border-[#22C55E]/60 text-[#22C55E]'
                          : isRec
                          ? 'border-[#F59E0B]/60 text-[#F59E0B]'
                          : isIgn
                          ? 'border-[#1E2635] text-[#8B97AB]'
                          : 'border-[#38BDF8]/60 text-[#38BDF8]'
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

                  <td className="px-3 py-3">
                    {svc.status === 'unknown' || svc.status === 'no_data' || svc.status === 'unconnected' ? (
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[#F59E0B]/10 border border-[#F59E0B]/40 text-[#F59E0B]">
                        <AlertTriangle className="w-3 h-3" />
                        <span>{svc.status === 'unknown' ? 'Unknown' : 'No data'}</span>
                      </span>
                    ) : svc.status === 'offline' ? (
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[#181F2E] border border-[#1E2635] text-[#8B97AB]">
                        <span>Offline</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[#22C55E]/10 border border-[#22C55E]/40 text-[#22C55E]">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Healthy Data</span>
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-3">
                    {svc.recoveryBinding ? (
                      <div className="flex items-center space-x-1 text-[#22C55E] text-[11px]">
                        <Shield className="w-3.5 h-3.5 shrink-0" />
                        <span
                          className="font-mono text-[10px] truncate max-w-28"
                          title={`${svc.recoveryBinding.runtime}: ${svc.recoveryBinding.target}`}
                        >
                          {svc.recoveryBinding.target}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[#8B97AB] text-[10px]">Observe-only</span>
                    )}
                  </td>

                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end space-x-1">
                      <button
                        type="button"
                        onClick={() => onTestConnection(svc)}
                        disabled={testingId === svc.id}
                        className="p-1.5 rounded hover:bg-[#1E2635] text-[#8B97AB] hover:text-[#E6EDF7] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                        title="Test telemetry source connection"
                      >
                        <Activity
                          className={`w-3.5 h-3.5 ${testingId === svc.id ? 'animate-spin text-[#38BDF8]' : ''}`}
                        />
                      </button>

                      {isOperator && (
                        <button
                          type="button"
                          onClick={() => onEdit(svc)}
                          className="p-1.5 rounded hover:bg-[#1E2635] text-[#8B97AB] hover:text-[#E6EDF7] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                          title="Edit service details"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {isOperator && (
                        <button
                          type="button"
                          onClick={() => onDelete(svc.id, svc.name)}
                          className="p-1.5 rounded hover:bg-[#EF4444]/10 text-[#8B97AB] hover:text-[#EF4444] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
        <div className="px-4 py-3 bg-[#0B0E14] border-t border-[#1E2635] flex items-center justify-between text-xs text-[#8B97AB]">
          <div>
            Page <span className="font-mono font-semibold text-[#E6EDF7]">{currentPage}</span> of{' '}
            <span className="font-mono font-semibold text-[#E6EDF7]">{totalPages}</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <button
              disabled={currentPage <= 1}
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              className="p-1 rounded bg-[#121722] border border-[#1E2635] disabled:opacity-40 hover:text-[#E6EDF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              className="p-1 rounded bg-[#121722] border border-[#1E2635] disabled:opacity-40 hover:text-[#E6EDF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
