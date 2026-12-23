import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { HealthStatus } from '../types/telemetry';

export interface TopologyNodeData {
  label: string;
  serviceId: string;
  type: 'gateway' | 'service' | 'database' | 'cache' | 'queue';
  status: HealthStatus;
  dataStatus?: 'fresh' | 'stale' | 'unknown' | string;
  cpu: number;
  latency: number;
  rps: number;
  replicas: number;
  isRootCause?: boolean;
  isInBlastRadius?: boolean;
}

export const TopologyNode = memo(
  ({ data, selected }: { data: TopologyNodeData; selected?: boolean }) => {
    const isCritical = data.status === 'critical';
    const isDegraded = data.status === 'degraded';
    const isOffline = data.status === 'offline' || data.status === 'failed';
    const isUnknown =
      data.status === 'unknown' ||
      data.status === 'stale' ||
      data.dataStatus === 'stale' ||
      data.dataStatus === 'unknown' ||
      isOffline;

    const borderClass = selected || data.isInBlastRadius
      ? 'border-[#3C8BCE]'
      : isCritical
      ? 'border-[#F2495C]'
      : isDegraded
      ? 'border-[#FF9830]'
      : isUnknown
      ? 'border-[#9CA3AF]/50'
      : 'border-[#73BF69]/70';

    const dotClass = isUnknown
      ? 'bg-[#9CA3AF]'
      : isCritical
      ? 'bg-[#F2495C]'
      : isDegraded
      ? 'bg-[#FF9830]'
      : 'bg-[#73BF69]';

    const hasLatency = !isUnknown && typeof data.latency === 'number' && data.latency > 0;
    const keyMetric = isUnknown
      ? '—'
      : hasLatency
      ? `${Math.round(data.latency)} ms`
      : typeof data.cpu === 'number'
      ? `${Math.round(data.cpu)}% CPU`
      : '—';

    return (
      <div
        className={`px-4 py-3 bg-[#232427] border ${borderClass} rounded min-w-[208px] transition-colors`}
      >
        <Handle
          type="target"
          position={Position.Top}
          className="w-2.5 h-2.5 bg-[#232427] border-2 border-[#3C8BCE] !top-[-5px]"
        />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
            <span className="font-sans text-[13px] font-medium text-[#E5E7EB] truncate">
              {data.label}
            </span>
          </div>
          {data.isRootCause && (
            <span className="text-xs font-medium text-[#F2495C] shrink-0">
              Root
            </span>
          )}
        </div>

        <div className="mt-1.5 flex items-center justify-between text-xs text-[#9CA3AF]">
          <span>{data.type || 'service'}</span>
          <span className="font-mono text-[#E5E7EB]">{keyMetric}</span>
        </div>

        <Handle
          type="source"
          position={Position.Bottom}
          className="w-2.5 h-2.5 bg-[#232427] border-2 border-[#3C8BCE] !bottom-[-5px]"
        />
      </div>
    );
  }
);
