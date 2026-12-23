import React from 'react';
import { CheckCircle2, Loader2, Lock, XCircle } from 'lucide-react';
import type { RecoveryAction } from '../../types/telemetry';

interface PendingApprovalsSectionProps {
  pendingApprovals: RecoveryAction[];
  approvedActionIds: Set<string>;
  loadingApprovalId: string | null;
  onApprove: (actionId: string, svcId: string, actionType?: string) => void;
  onReject: (actionId: string, svcId: string) => void;
}

export const PendingApprovalsSection: React.FC<PendingApprovalsSectionProps> = ({
  pendingApprovals,
  approvedActionIds,
  loadingApprovalId,
  onApprove,
  onReject,
}) => {
  return (
    <div className="p-4 bg-[#232427] border border-[#33353A] rounded space-y-3">
      <div className="flex items-center justify-between border-b border-[#33353A] pb-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              pendingApprovals.length > 0 ? 'bg-[#FF9830]' : 'bg-[#73BF69]'
            }`}
          />
          <h2 className="text-[13px] font-medium text-[#9CA3AF]">
            Approval gate ({pendingApprovals.length} pending)
          </h2>
        </div>
        <span className="text-[13px] text-[#9CA3AF]">
          Medium and high-risk actions require operator sign-off
        </span>
      </div>

      {pendingApprovals.length === 0 ? (
        <div className="text-xs text-[#9CA3AF] py-1">
          No pending plans waiting for operator approval.
        </div>
      ) : (
        <div className="space-y-2">
          {pendingApprovals.map((plan) => {
            const isApproved = approvedActionIds.has(plan.id);
            return (
              <div
                key={plan.id}
                className="p-3 bg-[#1D1D1F] border border-[#33353A] rounded flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <span className="font-medium text-[#E5E7EB]">{plan.title}</span>
                    <span className="text-[13px] font-mono text-[#FF9830]">
                      {plan.riskLevel || 'HIGH'}
                    </span>
                  </div>
                  <p className="text-[13px] text-[#9CA3AF]">{plan.description}</p>
                </div>

                <div className="flex items-center space-x-2">
                  {isApproved ? (
                    <span className="flex items-center space-x-1 text-[#73BF69] text-xs font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approved</span>
                    </span>
                  ) : (
                    <>
                      <button
                        onClick={() => onReject(plan.id, plan.targetServiceId)}
                        disabled={loadingApprovalId === plan.id}
                        className="px-2.5 py-1 rounded text-xs font-medium border border-[#33353A] hover:bg-[#2A2B2F] text-[#E5E7EB] transition-colors flex items-center space-x-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        onClick={() => onApprove(plan.id, plan.targetServiceId, plan.actionType)}
                        disabled={loadingApprovalId === plan.id}
                        className="px-3 py-1 rounded text-xs font-semibold bg-[#3C8BCE] hover:bg-[#4E99D9] text-[#1D1D1F] transition-colors flex items-center space-x-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                      >
                        {loadingApprovalId === plan.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" />
                        )}
                        <span>Approve</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
