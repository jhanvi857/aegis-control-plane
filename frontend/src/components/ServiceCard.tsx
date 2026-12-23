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
    healthy: 'bg-[#232427] text-[#73BF69] border-[#73BF69]/50',
    degraded: 'bg-[#232427] text-[#FF9830] border-[#FF9830]/50',
    critical: 'bg-[#232427] text-[#F2495C] border-[#F2495C]/60 animate-pulse-subtle',
    remediating: 'bg-[#232427] text-[#3C8BCE] border-[#33353A] animate-pulse',
    unknown: 'bg-[#232427] text-gray-400 border-gray-600/60',
    offline: 'bg-[#232427] text-gray-300 border-gray-500/70',
    failed: 'bg-[#232427] text-gray-300 border-gray-500/70',
    stale: 'bg-[#232427] text-gray-400 border-gray-600/60',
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
      className={`p-4 bg-[#232427] border rounded font-sans cursor-pointer transition-all  ${
        isSelected
          ? 'border-[#3C8BCE] ring-1 ring-[#3C8BCE] bg-[#232427]'
          : isCritical
          ? 'border-[#F2495C]/70 bg-[#232427]'
          : isDegraded
          ? 'border-[#FF9830]/70 bg-[#232427]'
          : 'border-[#33353A] hover:border-[#44474E]'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center space-x-2">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOffline || isUnknown ? 'bg-gray-400' : isCritical ? 'bg-[#F2495C]' : isDegraded ? 'bg-[#FF9830]' : 'bg-[#73BF69]'
              }`}
            />
            <h3 className="font-mono text-[16px] font-semibold leading-[24px] text-white">{service.name}</h3>
          </div>
          <span className="text-xs text-gray-400 uppercase font-semibold tracking-[0.06em]">
            Type: <span className="font-mono text-gray-300">{service.type}</span> | Ver: <span className="font-mono text-gray-300">{service.version}</span>
          </span>
        </div>

        <span
          className={`text-xs font-semibold tracking-[0.04em] uppercase leading-[16px] px-2 py-0.5 rounded border font-sans ${
            statusColorMap[service.status]
          }`}
        >
          {statusLabel[service.status]}
        </span>
      </div>

      {/* Primary Telemetry Metrics */}
      <div className="grid grid-cols-2 gap-2 my-3 text-xs">
        <div className="bg-[#1D1D1F] p-2 rounded border border-[#33353A] flex items-center justify-between min-w-0">
          <div className="flex items-center space-x-1.5 text-gray-400 shrink-0">
            <Cpu className="w-3.5 h-3.5 text-gray-400" />
            <span className="text-xs font-semibold tracking-[0.06em] uppercase">CPU</span>
          </div>
          <span className={`font-mono text-xs font-semibold shrink-0 ml-1.5 ${service.cpu > 80 ? 'text-[#F2495C]' : 'text-gray-200'}`}>
            {Number(service.cpu || 0).toFixed(1)}%
          </span>
        </div>

        <div className="bg-[#1D1D1F] p-2 rounded border border-[#33353A] flex items-center justify-between min-w-0">
          <div className="flex items-center space-x-1.5 text-gray-400 shrink-0">
            <Clock className="w-3.5 h-3.5 text-[#FF9830]" />
            <span className="text-xs font-semibold tracking-[0.06em] uppercase">Latency</span>
          </div>
          <span
            className={`font-mono text-xs font-semibold shrink-0 ml-1.5 ${service.latency > 150 ? 'text-[#F2495C]' : 'text-gray-200'}`}
          >
            {Number(service.latency || 0).toFixed(0)}ms
          </span>
        </div>

        <div className="bg-[#1D1D1F] p-2 rounded border border-[#33353A] flex items-center justify-between min-w-0">
          <div className="flex items-center space-x-1.5 text-gray-400 shrink-0">
            <HardDrive className="w-3.5 h-3.5 text-[#3C8BCE]" />
            <span className="text-xs font-semibold tracking-[0.06em] uppercase">Memory</span>
          </div>
          <span className="font-mono text-xs font-semibold text-gray-200 shrink-0 ml-1.5">
            {Number(service.memory || 0).toFixed(1)}%
          </span>
        </div>

        <div className="bg-[#1D1D1F] p-2 rounded border border-[#33353A] flex items-center justify-between min-w-0">
          <div className="flex items-center space-x-1.5 text-gray-400 shrink-0">
            <Layers className="w-3.5 h-3.5 text-[#73BF69]" />
            <span className="text-xs font-semibold tracking-[0.06em] uppercase">Replicas</span>
          </div>
          <span className="font-mono text-xs font-semibold text-gray-200 shrink-0 ml-1.5">
            {service.replicas}/{service.maxReplicas}
          </span>
        </div>
      </div>

      {/* Footer bar */}
      <div className="flex items-center justify-between pt-2 border-t border-[#33353A] text-[13px] text-gray-400">
        <span className="font-sans">Throughput: <span className="font-mono font-medium text-gray-300">{Number(service.rps || 0).toFixed(0)} req/s</span></span>
        <div className="flex items-center space-x-1 text-[#3C8BCE] font-semibold hover:underline">
          <span>Details</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </div>
      </div>
    </div>
  );
};
