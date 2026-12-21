import React from 'react';
import { History } from 'lucide-react';
import type { RecoveryHistoryItem } from '../../types/telemetry';

interface RecoveryHistorySectionProps {
  recoveryHistory: RecoveryHistoryItem[];
  onRollback: (planId: string) => void;
}

export const RecoveryHistorySection: React.FC<RecoveryHistorySectionProps> = ({
  recoveryHistory,
  onRollback,
}) => {
  return (
    <div className="p-4 bg-[#121722] border border-[#1E2635] rounded space-y-3">
      <div className="flex items-center space-x-2 border-b border-[#1E2635] pb-2.5">
        <History className="w-4 h-4 text-[#8B97AB]" />
        <h3 className="text-[11px] font-semibold text-[#8B97AB] uppercase tracking-[0.07em]">
          REMEDIATION EXECUTION HISTORY &amp; AUDIT LOG
        </h3>
      </div>

      <div className="space-y-1.5">
        {recoveryHistory.length === 0 ? (
          <div className="p-4 text-center text-[#8B97AB] text-xs">
            No recovery actions executed during current session.
          </div>
        ) : (
          recoveryHistory.map((item) => (
            <div
              key={item.id}
              className="p-2.5 bg-[#0B0E14] border border-[#1E2635] rounded flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center space-x-3">
                <span className="font-mono text-[#8B97AB] text-[10px]">{item.timestamp}</span>
                <span className="font-semibold text-[#E6EDF7]">{item.actionTitle}</span>
                <span className="font-mono text-[10px] text-[#8B97AB]">({item.targetService})</span>
              </div>

              <div className="flex items-center space-x-3">
                <span className="text-[#8B97AB] text-[11px]">
                  Risk: <span className="font-mono text-[#EF4444]">{item.riskBefore}%</span> {'->'}{' '}
                  <span className="font-mono text-[#22C55E]">{item.riskAfter}%</span>
                </span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded font-semibold uppercase border ${
                    item.status === 'Verified' || item.status === 'Completed'
                      ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/50'
                      : item.status === 'Verifying'
                      ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50'
                      : item.status === 'RolledBack'
                      ? 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/50'
                      : 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/50'
                  }`}
                >
                  {item.status} ({item.duration || 'pending'})
                </span>
                {(item.status === 'Verified' || item.status === 'Completed') &&
                  item.actionTitle.toLowerCase().includes('scale') && (
                    <button
                      onClick={() => onRollback(item.id)}
                      className="px-2 py-0.5 bg-[#181F2E] hover:bg-[#1E2635] text-[#E6EDF7] border border-[#1E2635] rounded text-[10px] font-semibold tracking-wider uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                      title="Revert scaled replicas"
                    >
                      Rollback
                    </button>
                  )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
