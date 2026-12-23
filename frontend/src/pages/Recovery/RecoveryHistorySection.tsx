import React from 'react';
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
    <div className="p-4 bg-[#232427] border border-[#33353A] rounded space-y-3">
      <div className="border-b border-[#33353A] pb-2">
        <h2 className="text-[13px] font-medium text-[#9CA3AF]">
          Execution history
        </h2>
      </div>

      <div className="space-y-1.5">
        {recoveryHistory.length === 0 ? (
          <div className="p-4 text-center text-[#9CA3AF] text-xs">
            No recovery actions executed during current session.
          </div>
        ) : (
          recoveryHistory.map((item) => {
            const dotClass =
              item.status === 'Verified' || item.status === 'Completed'
                ? 'bg-[#73BF69]'
                : item.status === 'Verifying'
                ? 'bg-[#FF9830]'
                : item.status === 'RolledBack'
                ? 'bg-[#9CA3AF]'
                : 'bg-[#F2495C]';

            return (
              <div
                key={item.id}
                className="p-2.5 bg-[#1D1D1F] border border-[#33353A] rounded flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center space-x-3">
                  <span className="font-mono text-[#9CA3AF] text-[13px]">{item.timestamp}</span>
                  <span className="font-medium text-[#E5E7EB]">{item.actionTitle}</span>
                  <span className="font-mono text-[13px] text-[#9CA3AF]">({item.targetService})</span>
                </div>

                <div className="flex items-center space-x-3">
                  <span className="text-[#9CA3AF] text-[13px]">
                    Risk: <span className="font-mono text-[#F2495C]">{item.riskBefore}%</span> {'->'}{' '}
                    <span className="font-mono text-[#73BF69]">{item.riskAfter}%</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#E5E7EB]">
                    <span className={`w-2 h-2 rounded-full ${dotClass}`} />
                    {item.status} ({item.duration || 'pending'})
                  </span>
                  {(item.status === 'Verified' || item.status === 'Completed') &&
                    item.actionTitle.toLowerCase().includes('scale') && (
                      <button
                        onClick={() => onRollback(item.id)}
                        className="px-2 py-0.5 bg-[#2A2B2F] hover:bg-[#33353A] text-[#E5E7EB] border border-[#33353A] rounded text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                        title="Revert scaled replicas"
                      >
                        Rollback
                      </button>
                    )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
