import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTelemetryStore } from '../store/useTelemetryStore';

export const SimulationBanner: React.FC = () => {
  const { systemMode } = useTelemetryStore();

  if (!systemMode?.simulationMode) {
    return null;
  }

  return (
    <div
      role="status"
      className="bg-[#232427] border-b border-[#FF9830]/40 px-5 py-1.5 flex items-center justify-center gap-2 text-xs font-sans text-[#FF9830]"
    >
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      <span className="font-semibold">Simulated actions: no real changes are made</span>
    </div>
  );
};
