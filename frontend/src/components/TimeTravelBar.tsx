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
    <div className="bg-[#121722] border-b border-[#38BDF8]/50 px-5 py-2 font-sans flex items-center justify-between sticky top-14 z-30">
      <div className="flex items-center space-x-3">
        <div className="p-1.5 bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40 rounded">
          <History className="w-4 h-4" />
        </div>
        <div>
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-[#38BDF8] text-[11px] uppercase tracking-[0.07em]">
              HISTORICAL TELEMETRY REPLAY
            </span>
            <span className="text-[10px] bg-[#181F2E] text-[#E6EDF7] border border-[#1E2635] px-1.5 py-0.5 rounded font-mono font-semibold uppercase">
              PAUSED
            </span>
          </div>
          <p className="text-[11px] text-[#8B97AB]">
            Snapshot timestamp:{' '}
            <span className="font-mono text-[#E6EDF7] font-medium">
              {currentSnapshot?.timestamp || 'Now'}
            </span>
          </p>
        </div>
      </div>

      {/* Scrub Slider */}
      <div className="flex-1 max-w-xl mx-6 flex items-center space-x-3">
        <span className="text-[10px] text-[#8B97AB] font-mono">
          {historySnapshots[0]?.timestamp || '-10m'}
        </span>
        <input
          type="range"
          min={0}
          max={maxIndex}
          value={timeTravelIndex}
          onChange={(e) => setTimeTravelIndex(parseInt(e.target.value, 10))}
          className="w-full h-1.5 bg-[#0B0E14] rounded appearance-none cursor-pointer accent-[#38BDF8]"
        />
        <span className="text-[10px] text-[#8B97AB] font-mono">
          {historySnapshots[maxIndex]?.timestamp || 'Live'}
        </span>
      </div>

      {/* Close button */}
      <button
        onClick={() => setTimeTravelActive(false)}
        className="flex items-center space-x-1 px-3 py-1.5 bg-[#0B0E14] hover:bg-[#181F2E] text-[#E6EDF7] border border-[#1E2635] rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
      >
        <span>EXIT</span>
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
