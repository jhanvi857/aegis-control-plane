import React, { useMemo, useState } from 'react';
import { ArrowUpDown } from 'lucide-react';
import type { Microservice } from '../../types/telemetry';
import { getServiceHealthKey } from './TopologyLeftPanel';

interface TopologyListTableProps {
  services: Microservice[];
  onSelectService: (id: string) => void;
}

type SortKey = 'name' | 'status' | 'cpu' | 'latency' | 'errorRate' | 'rps' | 'lastSeen';

export const TopologyListTable: React.FC<TopologyListTableProps> = ({
  services,
  onSelectService,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortAsc, setSortAsc] = useState<boolean>(true);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const sorted = useMemo(() => {
    const healthRank = { critical: 0, warning: 1, unknown: 2, healthy: 3 };
    return [...services].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortKey === 'status') {
        cmp = healthRank[getServiceHealthKey(a)] - healthRank[getServiceHealthKey(b)];
      } else if (sortKey === 'cpu') cmp = (a.cpu ?? -1) - (b.cpu ?? -1);
      else if (sortKey === 'latency') cmp = (a.latency ?? -1) - (b.latency ?? -1);
      else if (sortKey === 'errorRate') cmp = (a.errorRate ?? -1) - (b.errorRate ?? -1);
      else if (sortKey === 'rps') cmp = (a.rps ?? -1) - (b.rps ?? -1);
      else if (sortKey === 'lastSeen') {
        const aTs = a.lastSeen || a.lastTelemetryTime || '';
        const bTs = b.lastSeen || b.lastTelemetryTime || '';
        cmp = aTs.localeCompare(bTs);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [services, sortKey, sortAsc]);

  const HeaderBtn: React.FC<{ label: string; col: SortKey; right?: boolean }> = ({
    label,
    col,
    right,
  }) => (
    <button
      type="button"
      onClick={() => toggleSort(col)}
      className={`inline-flex items-center gap-1 font-medium text-sm text-[#9CA3AF] hover:text-[#E5E7EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] rounded ${right ? 'ml-auto' : ''
        }`}
    >
      <span>{label}</span>
      <ArrowUpDown className="w-3 h-3" />
    </button>
  );

  return (
    <div className="bg-[#232427] border border-[#33353A] rounded overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm text-[#E5E7EB] divide-y divide-[#33353A]">
          <thead className="bg-[#121114]">
            <tr>
              <th className="px-4 py-3"><HeaderBtn label="Name" col="name" /></th>
              <th className="px-3 py-3"><HeaderBtn label="Status" col="status" /></th>
              <th className="px-3 py-3 text-right"><HeaderBtn label="CPU" col="cpu" right /></th>
              <th className="px-3 py-3 text-right"><HeaderBtn label="p95" col="latency" right /></th>
              <th className="px-3 py-3 text-right"><HeaderBtn label="Error rate" col="errorRate" right /></th>
              <th className="px-3 py-3 text-right"><HeaderBtn label="RPS" col="rps" right /></th>
              <th className="px-4 py-3 text-right"><HeaderBtn label="Last seen" col="lastSeen" right /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#33353A]">
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-[#9CA3AF]">
                  No data
                </td>
              </tr>
            ) : (
              sorted.map((svc) => {
                const health = getServiceHealthKey(svc);
                const hasFresh = health !== 'unknown' && svc.dataStatus === 'fresh';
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
                const ts = svc.lastSeen || svc.lastTelemetryTime;

                return (
                  <tr
                    key={svc.id}
                    onClick={() => onSelectService(svc.id)}
                    className="hover:bg-[#2A2B2F] transition-colors cursor-pointer"
                  >
                    <td className="px-4 py-3 font-medium text-[#E5E7EB]">{svc.name}</td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${dotClass}`} />
                        <span>{statusLabel}</span>
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#3C8BCE]">
                      {hasFresh ? `${Math.round(svc.cpu)}%` : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#3C8BCE]">
                      {hasFresh ? `${svc.latency.toFixed(1)} ms` : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#3C8BCE]">
                      {hasFresh ? `${svc.errorRate.toFixed(2)}%` : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#3C8BCE]">
                      {hasFresh ? `${svc.rps.toFixed(1)} r/s` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#9CA3AF]">
                      {ts ? new Date(ts).toLocaleTimeString() : '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
