import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { HealthStatus } from '../../types/telemetry';

export interface EntityRingNodeData extends Record<string, unknown> {
  label: string;
  serviceId: string;
  type: string;
  status: HealthStatus;
  dataStatus?: string;
  latency?: number;
  rps?: number;
  isSelected?: boolean;
  isConnectedHighlight?: boolean;
  isDimmed?: boolean;
}

export const EntityRingNode = memo(({ data }: { data: EntityRingNodeData }) => {
  const isUnknown =
    data.status === 'unknown' ||
    data.status === 'stale' ||
    data.status === 'offline' ||
    data.status === 'failed' ||
    data.dataStatus === 'stale' ||
    data.dataStatus === 'unknown';
  const isCritical = !isUnknown && data.status === 'critical';
  const isWarning = !isUnknown && data.status === 'degraded';

  const ringClass = data.isSelected || data.isConnectedHighlight
    ? 'border-[#3C8BCE]'
    : isCritical
    ? 'border-[#F2495C]'
    : isWarning
    ? 'border-[#FF9830]'
    : isUnknown
    ? 'border-[#6E7175]'
    : 'border-[#73BF69]';

  const hasFreshMetrics = !isUnknown && data.dataStatus === 'fresh';
  const latencyText =
    hasFreshMetrics && typeof data.latency === 'number' ? `${data.latency.toFixed(1)} ms` : '—';
  const rpsText =
    hasFreshMetrics && typeof data.rps === 'number' ? `${data.rps.toFixed(1)} r/s` : '—';

  return (
    <div
      className={`flex flex-col items-center gap-1.5 select-none transition-opacity ${
        data.isDimmed ? 'opacity-25' : 'opacity-100'
      }`}
    >
      <div className="relative flex items-center justify-center">
        <Handle
          type="target"
          position={Position.Left}
          className="w-2 h-2 bg-[#232427] border border-[#33353A] !left-[-4px]"
        />

        <div
          className={`w-[104px] h-[104px] rounded-full bg-[#232427] border-2 ${ringClass} flex flex-col items-center justify-center text-center px-1.5`}
        >
          <span className="font-mono text-[13px] font-medium text-[#E5E7EB] leading-tight">
            {latencyText}
          </span>
          <span className="font-mono text-xs text-[#9CA3AF] leading-tight mt-0.5">
            {rpsText}
          </span>
        </div>

        <Handle
          type="source"
          position={Position.Right}
          className="w-2 h-2 bg-[#232427] border border-[#33353A] !right-[-4px]"
        />
      </div>

      <span
        className="text-[13px] font-medium text-[#E5E7EB] text-center max-w-[170px] truncate"
        title={data.label}
      >
        {data.label}
      </span>
    </div>
  );
});
