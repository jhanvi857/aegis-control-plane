import React from 'react';
import type { Microservice } from '../types/telemetry';
import { Cpu, Clock, HardDrive, Layers, ChevronRight } from 'lucide-react';

interface ServiceCardProps {
  service: Microservice;
  onSelect: (serviceId: string) => void;
  isSelected?: boolean;
}

export const ServiceCard: React.FC<ServiceCardProps> = ({
  service,
  onSelect,
  isSelected = false,
}) => {
  const isCritical = service.status === 'critical';
  const isDegraded = service.status === 'degraded';
  const isOffline = service.status === 'offline' || service.status === 'failed';
  const isUnknown = service.status === 'unknown' || service.status === 'stale';

  const statusColorMap = {
    healthy: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/50',
    degraded: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50',
    critical: 'bg-[#EF4444]/20 text-[#EF4444] border-[#EF4444]/60 animate-pulse-subtle',
    remediating: 'bg-cyan-950/40 text-cyan-300 border-cyan-700 animate-pulse',
    unknown: 'bg-gray-800/50 text-gray-400 border-gray-600/60',
    offline: 'bg-gray-800/50 text-gray-300 border-gray-500/70',
    failed: 'bg-gray-800/50 text-gray-300 border-gray-500/70',
    stale: 'bg-gray-800/50 text-gray-400 border-gray-600/60',
  };

  const statusLabel = {
    healthy: 'HEALTHY',
    degraded: 'WARNING',
    critical: 'CRITICAL',
    remediating: 'REMEDIATING',
    unknown: service.dataStatus === 'stale' ? 'STALE' : 'UNKNOWN',
    offline: 'OFFLINE',
    failed: 'OFFLINE',
    stale: 'STALE',
  };

  return (
    <div
      onClick={() => onSelect(service.id)}
      className={`p-4 bg-[#121722] border rounded-lg font-sans cursor-pointer transition-all shadow-sm ${
        isSelected
          ? 'border-[#38BDF8] ring-1 ring-[#38BDF8] bg-[#38BDF8]/10'
          : isCritical
          ? 'border-[#EF4444]/70 bg-[#EF4444]/10'
          : isDegraded
          ? 'border-[#F59E0B]/70 bg-[#F59E0B]/10'
          : 'border-[#1E2635] hover:border-[#2C374D]'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center space-x-2">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOffline || isUnknown ? 'bg-gray-400' : isCritical ? 'bg-[#EF4444]' : isDegraded ? 'bg-[#F59E0B]' : 'bg-[#22C55E]'
              }`}
            />
            <h3 className="font-mono text-[16px] font-semibold leading-[24px] text-white">{service.name}</h3>
          </div>
          <span className="text-[10px] text-gray-400 uppercase font-semibold tracking-[0.06em]">
            Type: <span className="font-mono text-gray-300">{service.type}</span> | Ver: <span className="font-mono text-gray-300">{service.version}</span>
          </span>
        </div>

        <span
          className={`text-[10px] font-semibold tracking-[0.04em] uppercase leading-[16px] px-2 py-0.5 rounded border font-sans ${
            statusColorMap[service.status]
          }`}
        >
          {statusLabel[service.status]}
        </span>
      </div>

      {/* Primary Telemetry Metrics */}
      <div className="grid grid-cols-2 gap-2 my-3 text-xs">
        <div className="bg-[#0B0E14] p-2 rounded-md border border-[#1E2635] flex items-center justify-between min-w-0">
          <div className="flex items-center space-x-1.5 text-gray-400 shrink-0">
            <Cpu className="w-3.5 h-3.5 text-gray-400" />
            <span className="text-[10px] font-semibold tracking-[0.06em] uppercase">CPU</span>
          </div>
          <span className={`font-mono text-xs font-semibold shrink-0 ml-1.5 ${service.cpu > 80 ? 'text-[#EF4444]' : 'text-gray-200'}`}>
            {Number(service.cpu || 0).toFixed(1)}%
          </span>
        </div>

        <div className="bg-[#0B0E14] p-2 rounded-md border border-[#1E2635] flex items-center justify-between min-w-0">
          <div className="flex items-center space-x-1.5 text-gray-400 shrink-0">
            <Clock className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span className="text-[10px] font-semibold tracking-[0.06em] uppercase">Latency</span>
          </div>
          <span
            className={`font-mono text-xs font-semibold shrink-0 ml-1.5 ${service.latency > 150 ? 'text-[#EF4444]' : 'text-gray-200'}`}
          >
            {Number(service.latency || 0).toFixed(0)}ms
          </span>
        </div>

        <div className="bg-[#0B0E14] p-2 rounded-md border border-[#1E2635] flex items-center justify-between min-w-0">
          <div className="flex items-center space-x-1.5 text-gray-400 shrink-0">
            <HardDrive className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span className="text-[10px] font-semibold tracking-[0.06em] uppercase">Memory</span>
          </div>
          <span className="font-mono text-xs font-semibold text-gray-200 shrink-0 ml-1.5">
            {Number(service.memory || 0).toFixed(1)}%
          </span>
        </div>

        <div className="bg-[#0B0E14] p-2 rounded-md border border-[#1E2635] flex items-center justify-between min-w-0">
          <div className="flex items-center space-x-1.5 text-gray-400 shrink-0">
            <Layers className="w-3.5 h-3.5 text-[#22C55E]" />
            <span className="text-[10px] font-semibold tracking-[0.06em] uppercase">Replicas</span>
          </div>
          <span className="font-mono text-xs font-semibold text-gray-200 shrink-0 ml-1.5">
            {service.replicas}/{service.maxReplicas}
          </span>
        </div>
      </div>

      {/* Footer bar */}
      <div className="flex items-center justify-between pt-2 border-t border-[#1E2635] text-[11px] text-gray-400">
        <span className="font-sans">Throughput: <span className="font-mono font-medium text-gray-300">{Number(service.rps || 0).toFixed(0)} req/s</span></span>
        <div className="flex items-center space-x-1 text-[#38BDF8] font-semibold hover:underline">
          <span>Details</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </div>
      </div>
    </div>
  );
};
