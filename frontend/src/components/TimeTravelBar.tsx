import React from 'react';
import { useTelemetryStore } from '../store/useTelemetryStore';
import { History, X } from 'lucide-react';

export const TimeTravelBar: React.FC = () => {
  const {
    isTimeTravelActive,
    setTimeTravelActive,
    timeTravelIndex,
    setTimeTravelIndex,
    historySnapshots,
  } = useTelemetryStore();

  if (!isTimeTravelActive) return null;

  const maxIndex = Math.max(0, historySnapshots.length - 1);
  const currentSnapshot = historySnapshots[timeTravelIndex] || historySnapshots[maxIndex];

  return (
    <div className="bg-[#232427] border-b border-[#3C8BCE]/50 px-5 py-2 font-sans flex items-center justify-between sticky top-14 z-30">
      <div className="flex items-center space-x-3">
        <div className="p-1.5 bg-[#232427] text-[#3C8BCE] border border-[#3C8BCE]/40 rounded">
          <History className="w-4 h-4" />
        </div>
        <div>
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-[#3C8BCE] text-[13px] uppercase tracking-[0.07em]">
              HISTORICAL TELEMETRY REPLAY
            </span>
            <span className="text-xs bg-[#2A2B2F] text-[#E5E7EB] border border-[#33353A] px-1.5 py-0.5 rounded font-mono font-semibold uppercase">
              PAUSED
            </span>
          </div>
          <p className="text-[13px] text-[#9CA3AF]">
            Snapshot timestamp:{' '}
            <span className="font-mono text-[#E5E7EB] font-medium">
              {currentSnapshot?.timestamp || 'Now'}
            </span>
          </p>
        </div>
      </div>

      {/* Scrub Slider */}
      <div className="flex-1 max-w-xl mx-6 flex items-center space-x-3">
        <span className="text-xs text-[#9CA3AF] font-mono">
          {historySnapshots[0]?.timestamp || '-10m'}
        </span>
        <input
          type="range"
          min={0}
          max={maxIndex}
          value={timeTravelIndex}
          onChange={(e) => setTimeTravelIndex(parseInt(e.target.value, 10))}
          className="w-full h-1.5 bg-[#1D1D1F] rounded appearance-none cursor-pointer accent-[#3C8BCE]"
        />
        <span className="text-xs text-[#9CA3AF] font-mono">
          {historySnapshots[maxIndex]?.timestamp || 'Live'}
        </span>
      </div>

      {/* Close button */}
      <button
        onClick={() => setTimeTravelActive(false)}
        className="flex items-center space-x-1 px-3 py-1.5 bg-[#1D1D1F] hover:bg-[#2A2B2F] text-[#E5E7EB] border border-[#33353A] rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
      >
        <span>EXIT</span>
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
