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
    <div className="p-4 bg-[#121722] border border-[#F59E0B]/50 rounded space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/40 rounded">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-semibold text-[11px] uppercase tracking-[0.07em] text-[#F59E0B]">
                AUTHORITY BOUNDARY GATE
              </span>
              <span className="text-[10px] bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/40 px-1.5 py-0.5 rounded font-semibold uppercase">
                POLICY: MEDIUM &amp; HIGH RISK REQUIRE APPROVAL
              </span>
            </div>
            <p className="text-[12px] text-[#8B97AB] mt-0.5">
              Destructive or topology-altering actions require operator sign-off before orchestrator dispatch.
            </p>
          </div>
        </div>
      </div>

      {pendingApprovals.length === 0 ? (
        <div className="p-3 bg-[#0B0E14] border border-[#1E2635] rounded text-xs text-[#8B97AB] flex items-center justify-between">
          <span>
            No pending high-risk plans waiting for operator approval. Low-risk remediations execute autonomously.
          </span>
          <span className="text-[10px] font-mono text-[#22C55E]">GATE CLEAR</span>
        </div>
      ) : (
        <div className="space-y-2">
          {pendingApprovals.map((plan) => {
            const isApproved = approvedActionIds.has(plan.id);
            return (
              <div
                key={plan.id}
                className="p-3 bg-[#0B0E14] border border-[#F59E0B]/40 rounded flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <span className="font-semibold text-[#E6EDF7]">{plan.title}</span>
                    <span className="text-[10px] font-mono bg-[#F59E0B]/15 text-[#F59E0B] px-1.5 py-0.5 rounded border border-[#F59E0B]/40 uppercase">
                      {plan.riskLevel || 'HIGH'} RISK
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8B97AB]">{plan.description}</p>
                </div>

                <div className="flex items-center space-x-2">
                  {isApproved ? (
                    <span className="flex items-center space-x-1 text-[#22C55E] text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>APPROVAL RECORDED</span>
                    </span>
                  ) : (
                    <>
                      <button
                        onClick={() => onReject(plan.id, plan.targetServiceId)}
                        disabled={loadingApprovalId === plan.id}
                        className="px-2.5 py-1 rounded text-xs font-semibold border border-[#1E2635] hover:border-[#8B97AB] text-[#E6EDF7] transition-colors flex items-center space-x-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>REJECT</span>
                      </button>
                      <button
                        onClick={() => onApprove(plan.id, plan.targetServiceId, plan.actionType)}
                        disabled={loadingApprovalId === plan.id}
                        className="px-3 py-1 rounded text-xs font-semibold bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 text-[#F59E0B] border border-[#F59E0B]/60 transition-colors flex items-center space-x-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                      >
                        {loadingApprovalId === plan.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" />
                        )}
                        <span>GRANT OPERATOR APPROVAL</span>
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
