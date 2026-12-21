import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Server, Database, HardDrive, Layers, Activity } from 'lucide-react';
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
}

export const TopologyNode = memo(({ data }: { data: TopologyNodeData }) => {
  const isCritical = data.status === 'critical';
  const isDegraded = data.status === 'degraded';
  const isOffline = data.status === 'offline' || data.status === 'failed';
  const isUnknown = data.status === 'unknown' || data.status === 'stale' || data.dataStatus === 'stale' || data.dataStatus === 'unknown';

  const typeIconMap = {
    gateway: Activity,
    service: Server,
    database: Database,
    cache: HardDrive,
    queue: Layers,
  };

  const Icon = typeIconMap[data.type] || Server;

  const stateLabel = isOffline ? 'Offline' : isCritical ? 'Critical' : isDegraded ? 'Warning' : isUnknown ? 'Unknown' : 'Healthy';

  return (
    <div
      className={`px-3.5 py-3 bg-[#121722] border rounded-lg min-w-48  transition-all ${
        isOffline
          ? 'border-gray-500 ring-1 ring-gray-500/70 bg-gray-500/10'
          : isCritical
          ? 'border-[#EF4444] ring-1 ring-[#EF4444]/70 bg-[#EF4444]/10'
          : isDegraded
          ? 'border-[#F59E0B] ring-1 ring-[#F59E0B]/60 bg-[#F59E0B]/10'
          : 'border-[#1E2635] hover:border-[#2C374D]'
      }`}
    >
      {/* Target input handles */}
      <Handle
        type="target"
        position={Position.Top}
        className="w-2.5 h-2.5 bg-[#121722] border-2 border-[#38BDF8] !top-[-5px]"
      />

      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center space-x-2">
          <div
            className={`p-1.5 rounded-md border ${
              isOffline || isUnknown
                ? 'bg-gray-500/15 text-gray-400 border-gray-500/50'
                : isCritical
                ? 'bg-[#EF4444]/20 text-[#EF4444] border-[#EF4444]/60'
                : isDegraded
                ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/60'
                : 'bg-[#0B0E14] text-gray-400 border-[#1E2635]'
            }`}
          >
            <Icon className="w-3 h-3" />
          </div>
          <div>
            <div className="font-mono text-[12px] font-semibold leading-tight text-white">{data.label}</div>
            <div className={`font-sans text-[11px] font-semibold leading-tight ${
              isOffline || isUnknown ? 'text-gray-400' : isCritical ? 'text-[#EF4444]' : isDegraded ? 'text-[#F59E0B]' : 'text-[#22C55E]'
            }`}>
              {stateLabel}
            </div>
          </div>
        </div>

        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            isOffline || isUnknown
              ? 'bg-gray-400'
              : isCritical
              ? 'bg-[#EF4444]'
              : isDegraded
              ? 'bg-[#F59E0B]'
              : 'bg-[#22C55E]'
          }`}
        />
      </div>

      <div className="grid grid-cols-2 gap-1 text-[10px] text-gray-200 bg-[#0B0E14] p-2 rounded-md border border-[#1E2635]">
        <div className="flex items-center justify-between min-w-0">
          <span className="font-sans text-[10px] text-gray-400 shrink-0">CPU</span>
          <span className={`font-mono text-[10px] font-normal shrink-0 ml-1 ${data.cpu > 80 ? 'text-[#EF4444] font-semibold' : 'text-gray-300'}`}>
            {Number(data.cpu || 0).toFixed(0)}%
          </span>
        </div>

        <div className="flex items-center justify-between min-w-0">
          <span className="font-sans text-[10px] text-gray-400 shrink-0">Lat</span>
          <span className={`font-mono text-[10px] font-normal shrink-0 ml-1 ${data.latency > 150 ? 'text-[#EF4444] font-semibold' : 'text-gray-300'}`}>
            {Number(data.latency || 0).toFixed(0)}ms
          </span>
        </div>
      </div>

      {data.isRootCause && (
        <div className="mt-2 text-[10px] font-sans font-semibold tracking-[0.04em] uppercase bg-[#38BDF8] text-white border border-[#0EA5E9] px-2 py-0.5 rounded text-center">
          ROOT CAUSE
        </div>
      )}

      {/* Source output handles */}
      <Handle
        type="source"
        position={Position.Bottom}
        className="w-2.5 h-2.5 bg-[#121722] border-2 border-[#38BDF8] !bottom-[-5px]"
      />
    </div>
  );
});
