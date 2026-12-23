import React, { useState, useEffect } from 'react';
import { useTelemetryStore, getMLPrediction, calculateSystemRisk } from '../../store/useTelemetryStore';
import { useAuthStore } from '../../store/useAuthStore';
import { recoveryApi } from '../../api/recovery';
import { appsApi } from '../../api/apps';
import { EmptyOnboardingCard } from '../../components/EmptyOnboardingCard';
import { PendingApprovalsSection } from './PendingApprovalsSection';
import { RecoveryHistorySection } from './RecoveryHistorySection';
import type { RecoveryAction } from '../../types/telemetry';
import {
  RotateCcw,
  PlusCircle,
  Database,
  Zap,
  Lock,
  Loader2,
  CheckCircle2,
  ShieldAlert,
  XCircle,
  AlertTriangle,
} from 'lucide-react';

export const Recovery: React.FC = () => {
  const { services, activeFaults, recoveryHistory, executeRecoveryAction, approveAction, rejectAction } =
    useTelemetryStore();
  const { user } = useAuthStore();
  const prediction = getMLPrediction(services, activeFaults);
  const risk = calculateSystemRisk(services, activeFaults);
  const hasFreshData = services.some((service) => service.dataStatus === 'fresh');

  const [executingActionId, setExecutingActionId] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [apiRecommendations, setApiRecommendations] = useState<RecoveryAction[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<RecoveryAction[]>([]);
  const [approvedActionIds, setApprovedActionIds] = useState<Set<string>>(new Set());
  const [loadingApprovalId, setLoadingApprovalId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [applicationPredictions, setApplicationPredictions] = useState<Record<string, { engine?: string; failureProbability: number; state?: string }>>({});

  // Default target service to root cause service or first non-healthy / first service
  const targetServiceId =
    selectedTargetId ||
    prediction.rootCauseServiceId ||
    (services.find((s) => s.status !== 'healthy')?.id || (services.length > 0 ? services[0].id : ''));

  // Fetch live recommendations and pending approval items from API
  const refreshActions = async () => {
    try {
      const [recs, pending] = await Promise.all([
        recoveryApi.getRecommendations(),
        recoveryApi.getPending(),
      ]);
      if (Array.isArray(recs)) {
        setApiRecommendations(recs);
        const predictions = await Promise.all(recs.filter((action) => action.targetServiceId.includes('/')).map(async (action) => {
          const [appId, serviceId] = action.targetServiceId.split('/');
          try {
            return [action.targetServiceId, await appsApi.getServicePrediction(appId, serviceId)] as const;
          } catch {
            return null;
          }
        }));
        const validPredictions = predictions.filter((item): item is readonly [string, import('../../types/telemetry').PredictionOutput] => item !== null);
        setApplicationPredictions(Object.fromEntries(validPredictions));
      }
      if (Array.isArray(pending)) {
        setPendingApprovals(pending);
      }
    } catch (err) {
      console.warn('[Recovery] Could not load dynamic recommendations from backend:', err);
    }
  };

  useEffect(() => {
    refreshActions();
    const interval = setInterval(refreshActions, 3000);
    return () => clearInterval(interval);
  }, [targetServiceId]);

  const isActionDeclared = (serviceId: string, actionType: string): boolean => {
    const svc = services.find((s) => s.id === serviceId);
    if (!svc?.capabilities || !svc.capabilities.trim()) return true;
    const caps = svc.capabilities.split(',').map((c) => c.trim().toUpperCase().replace(/-/g, '_')).filter(Boolean);
    if (caps.length === 0) return true;
    const norm = actionType.trim().toUpperCase().replace(/-/g, '_');
    const alias = norm === 'SCALE' ? 'SCALE_UP' : norm === 'REROUTE' ? 'REROUTE_TRAFFIC' : norm;
    return caps.includes(norm) || caps.includes(alias);
  };

  // Merge recommendations from API and prediction engine, filtered by declared service capabilities
  const activeRecommendations = (
    apiRecommendations.length > 0
      ? apiRecommendations
      : (prediction.recommendedActions || [])
  ).filter((act) => (!selectedTargetId || act.targetServiceId === selectedTargetId) && isActionDeclared(act.targetServiceId, act.actionType));

  const handleGrantApproval = async (actionId: string, svcId: string, actionType?: string) => {
    setLoadingApprovalId(actionId);
    const approverIdentity = user?.email || 'Authorized Operator';
    try {
      if (svcId.includes('/')) {
        await recoveryApi.approveApplicationAction(svcId.split('/')[0], actionId);
      } else {
        await approveAction(actionId, svcId, actionType, approverIdentity);
      }
      setApprovedActionIds((prev) => new Set(prev).add(actionId));
      setStatusMessage({ type: 'success', text: `Approval granted by ${approverIdentity} for ${actionType || 'action'} on ${svcId}. Ready for dispatch.` });
      await refreshActions();
    } catch (err) {
      setStatusMessage({ type: 'error', text: `Failed to record approval: ${err}` });
    } finally {
      setLoadingApprovalId(null);
    }
  };

  const handleRejectAction = async (actionId: string, svcId: string) => {
    setLoadingApprovalId(actionId);
    try {
      await rejectAction(actionId, svcId);
      setApprovedActionIds((prev) => {
        const next = new Set(prev);
        next.delete(actionId);
        return next;
      });
      setStatusMessage({ type: 'success', text: `Action proposal ${actionId} rejected by operator.` });
      await refreshActions();
    } catch (err) {
      setStatusMessage({ type: 'error', text: `Failed to reject proposal: ${err}` });
    } finally {
      setLoadingApprovalId(null);
    }
  };

  const handleExecute = async (
    actionType: string,
    serviceId: string,
    actionId: string,
    title: string,
    _requiresApproval?: boolean
  ) => {
    const finalServiceId = serviceId || targetServiceId;
    if (finalServiceId.includes('/')) {
      setStatusMessage({ type: 'error', text: 'Application actions use the customer agent pull model; execution is dispatched after agent polling.' });
      return;
    }
    if (!prediction.incident) {
      setStatusMessage({ type: 'error', text: 'Watch state only: recovery is blocked until fresh telemetry shows a sustained incident.' });
      return;
    }
    setExecutingActionId(actionId || title);
    setStatusMessage(null);

    try {
      const policy = await recoveryApi.checkPolicy(actionType, finalServiceId).catch(() => null);
      if (policy && policy.cooldownRemainingSec > 0) {
        setStatusMessage({
          type: 'error',
          text: `Safety Cooldown Active: ${finalServiceId} was recently remediated. Wait ${policy.cooldownRemainingSec}s before retrying.`,
        });
        setExecutingActionId(null);
        return;
      }

      await executeRecoveryAction(actionType, finalServiceId, actionId || title, true);
      setStatusMessage({
        type: 'success',
        text: `Dispatched ${title}. Telemetry verification active (recovery state monitored until confirmed).`,
      });
      await refreshActions();
    } catch (err: unknown) {
      const errObj = err as { status?: number; error?: string; message?: string };
      if (errObj?.status === 403 || errObj?.message?.includes('403') || errObj?.message?.includes('approval') || errObj?.error?.includes('approval')) {
        setStatusMessage({
          type: 'error',
          text: `Approval Required (HTTP 403): ${errObj?.message || errObj?.error || 'High-risk action requires human operator sign-off.'}`,
        });
      } else {
        setStatusMessage({
          type: 'error',
          text: `Execution failed: ${errObj?.error || errObj?.message || 'Unknown error'}. Please retry.`,
        });
      }
    } finally {
      setTimeout(() => {
        setExecutingActionId(null);
      }, 1500);
    }
  };

  const handleRollback = async (planId: string) => {
    try {
      const res = await recoveryApi.rollbackAction(planId);
      setStatusMessage({
        type: 'success',
        text: res.message || `Successfully initiated rollback for ${planId}`,
      });
      await refreshActions();
    } catch (err: unknown) {
      const errObj = err as { message?: string };
      setStatusMessage({
        type: 'error',
        text: errObj?.message || 'Failed to rollback action',
      });
    }
  };

  // Helper icon selector based on action type
  const getActionIcon = (actionType: string) => {
    const norm = (actionType || '').toLowerCase();
    if (norm.includes('scale')) return <PlusCircle className="w-3.5 h-3.5 text-[#3C8BCE]" />;
    if (norm.includes('pool')) return <Database className="w-3.5 h-3.5 text-[#3C8BCE]" />;
    if (norm.includes('flush')) return <Zap className="w-3.5 h-3.5 text-[#73BF69]" />;
    if (norm.includes('reroute') || norm.includes('isolate')) return <AlertTriangle className="w-3.5 h-3.5 text-[#FF9830]" />;
    return <RotateCcw className="w-3.5 h-3.5 text-[#FF9830]" />;
  };

  // Only dispatch actions returned by the backend decision service.
  const heroAction = activeRecommendations[0] || null;

  return (
    <div className="p-6 space-y-5 font-sans">
      {/* Header */}
      <div className="border-b border-[#33353A] pb-4">
        <h1 className="text-2xl font-semibold text-[#E5E7EB]">Recovery</h1>
        <p className="text-sm text-[#9CA3AF] mt-0.5">
          Dependency-ordered recovery execution, approval gating, and verification
        </p>
      </div>

      {/* Empty State */}
      {services.length === 0 && (
        <EmptyOnboardingCard
          title="No services registered for recovery"
          description="Register services and declare their allowed recovery capabilities to enable automated or approval-gated remediation."
        />
      )}

      {/* Notification Banner */}
      {statusMessage && (
        <div
          className={`p-3 rounded border text-xs flex items-center justify-between ${statusMessage.type === 'success'
              ? 'bg-[#232427] border-[#73BF69]/40 text-[#73BF69]'
              : 'bg-[#232427] border-[#F2495C]/50 text-[#3C8BCE]'
            }`}
        >
          <span>{statusMessage.text}</span>
          <button onClick={() => setStatusMessage(null)} className="text-gray-400 hover:text-white ml-2">
            &times;
          </button>
        </div>
      )}

      {/* Recommended Action Hero Banner */}
      {hasFreshData && heroAction && (prediction.incident || activeRecommendations.length > 0) ? (
        <div className="p-4 bg-[#232427] border border-[#3C8BCE] rounded space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 text-[13px] font-semibold text-[#3C8BCE] uppercase tracking-[0.07em]">
              <ShieldAlert className="w-4 h-4" />
              <span>
                AEGIS DECISION ENGINE: {prediction.faultFamily ? `${prediction.faultFamily.toUpperCase()} REMEDIATION` : 'REMEDIATION PROPOSAL'}
              </span>
            </div>

            <div className="flex items-center space-x-2">
              {prediction.faultFamily && (
                <span className="text-xs font-mono bg-[#232427] border border-[#3C8BCE] text-[#3C8BCE] px-2 py-0.5 rounded">
                  FAMILY: {prediction.faultFamily.toUpperCase()}
                </span>
              )}
              <span className="text-xs font-semibold tracking-[0.04em] uppercase bg-[#3C8BCE] text-white px-2 py-0.5 rounded">
                CONFIDENCE: {prediction.confidence.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[16px] font-semibold text-white mb-1">
                {heroAction.title}
              </h2>
              <p className="text-[12px] text-gray-300 font-normal leading-[16px]">
                Target workload: <span className="font-mono font-semibold text-white">{prediction.rootCauseServiceName || heroAction.targetServiceId}</span>. {heroAction.description || prediction.rootCauseReason}. Current risk score: {risk}%; recovery outcome requires post-action verification.
              </p>
            </div>

            {heroAction.requiresApproval && !approvedActionIds.has(heroAction.id) ? (
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => handleRejectAction(heroAction.id, heroAction.targetServiceId)}
                  disabled={loadingApprovalId === heroAction.id}
                  className="px-3 py-2 rounded text-xs font-semibold border border-gray-600 hover:border-gray-400 text-gray-300 transition-all flex items-center space-x-1"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>REJECT</span>
                </button>
                <button
                  onClick={() => handleGrantApproval(heroAction.id, heroAction.targetServiceId, heroAction.actionType)}
                  disabled={loadingApprovalId === heroAction.id}
                  className="px-4 py-2 rounded text-xs font-semibold bg-[#232427] hover:bg-[#232427] text-amber-300 border border-[#FF9830] transition-all flex items-center space-x-2 "
                >
                  {loadingApprovalId === heroAction.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span className="text-xs uppercase tracking-[0.04em]">APPROVE ACTION FIRST</span>
                </button>
              </div>
            ) : (
              <button
                onClick={() =>
                  handleExecute(
                    heroAction.actionType,
                    heroAction.targetServiceId,
                    heroAction.id,
                    heroAction.title,
                    Boolean(heroAction.requiresApproval)
                  )
                }
                disabled={executingActionId === heroAction.id || executingActionId === heroAction.title}
                className={`px-4 py-2 rounded text-xs font-semibold transition-all flex items-center space-x-2  ${executingActionId === heroAction.id || executingActionId === heroAction.title
                    ? 'bg-[#3C8BCE] text-white border border-[#3C8BCE]'
                    : 'bg-[#3C8BCE] hover:bg-[#3C8BCE] text-white border border-[#3C8BCE]'
                  }`}
              >
                {executingActionId === heroAction.id || executingActionId === heroAction.title ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                    <span className="text-xs uppercase tracking-[0.04em]">EXECUTING INTERVENTION...</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    <span className="text-xs uppercase tracking-[0.04em]">EXECUTE AEGIS INTERVENTION</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[#232427] border border-[#33353A] border-l-2 border-l-[#FF9830] rounded px-3 py-2 text-xs text-[#9CA3AF]" role="status">
          {!hasFreshData
            ? 'No fresh telemetry is available. Recovery recommendations are withheld until current service evidence arrives.'
            : 'No active incident or backend recovery recommendation is available from current telemetry.'}
        </div>
      )}

      {/* Authority Boundary / Human Approval Gate */}
      <PendingApprovalsSection
        pendingApprovals={pendingApprovals}
        approvedActionIds={approvedActionIds}
        loadingApprovalId={loadingApprovalId}
        onApprove={handleGrantApproval}
        onReject={handleRejectAction}
      />

      {/* Dynamic Incident Remediation Actions (Replacing static cards) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <h3 className="text-[13px] font-semibold text-gray-300 uppercase tracking-[0.07em] leading-[16px]">
              INCIDENT REMEDIATION CANDIDATES
            </h3>
            <span className="text-xs text-gray-400">
              (Derived by Python Decision Engine from observed telemetry)
            </span>
          </div>

          <div className="flex items-center space-x-2 text-xs">
            <span className="text-gray-400">Target Workload:</span>
            <select
              value={selectedTargetId}
              onChange={(e) => setSelectedTargetId(e.target.value)}
              className="bg-[#1D1D1F] border border-[#33353A] text-gray-200 text-xs rounded px-2.5 py-1 focus:outline-none focus:border-[#3C8BCE]"
            >
              <option value="">All Anomalous Services</option>
              {services.map((svc) => (
                <option key={svc.id} value={svc.id}>
                  {svc.name} ({svc.id}) [{svc.status.toUpperCase()}]
                </option>
              ))}
            </select>
          </div>
        </div>

        {activeRecommendations.length === 0 ? (
          <div className="p-8 bg-[#232427] border border-[#33353A] rounded text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-[#73BF69] mx-auto" />
            <h4 className="text-sm font-semibold text-white">Cluster Operating Nominally</h4>
            <p className="text-xs text-gray-400 max-w-md mx-auto">
              No active fault signatures or degraded thresholds detected on the selected workload. The decision engine will prescribe targeted candidate actions upon anomaly injection.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeRecommendations.map((act) => {
              const requiresApproval = Boolean(act.requiresApproval);
              const isApplicationAction = act.targetServiceId.includes('/');
              const isApproved = approvedActionIds.has(act.id);
              const riskColor =
                act.riskLevel === 'HIGH'
                  ? 'border-[#F2495C]/60 text-[#3C8BCE]'
                  : act.riskLevel === 'MEDIUM'
                    ? 'border-[#FF9830]/60 text-amber-300'
                    : 'border-[#73BF69]/60 text-[#73BF69]';

              return (
                <div
                  key={act.id}
                  className="p-4 bg-[#232427] border border-[#33353A] hover:border-[#44474E] rounded flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        {getActionIcon(act.actionType)}
                        <span className="font-semibold text-xs text-white">{act.title}</span>
                      </div>
                      <span className={`text-xs font-mono px-1.5 py-0.5 rounded border uppercase ${riskColor}`}>
                        {act.riskLevel || 'LOW'}
                      </span>
                    </div>

                    <p className="text-[13px] text-gray-400 font-normal leading-[16px]">
                      {act.description}
                    </p>
                    {act.evidence && act.evidence.length > 0 && (
                      <div className="text-xs text-gray-400 space-y-0.5">
                        <div className="font-semibold text-gray-300">Evidence</div>
                        {act.evidence.map((item) => (
                          <div key={`${act.id}-${item.metric}`}>
                            {item.metric}: <span className="text-white">{item.value}{item.unit ? ` ${item.unit}` : ''}</span>
                            {item.threshold !== undefined ? ` (threshold ${item.threshold})` : ''}
                          </div>
                        ))}
                      </div>
                    )}
                    {act.expectedEffect && (
                      <div className="text-xs text-gray-400">
                        Expected effect: <span className="text-gray-200">{act.expectedEffect}</span>
                      </div>
                    )}
                    {isApplicationAction && applicationPredictions[act.targetServiceId] && (
                      <div className="text-xs text-[#3C8BCE]">
                        Prediction: {applicationPredictions[act.targetServiceId].state || 'unknown'} · risk {applicationPredictions[act.targetServiceId].failureProbability.toFixed(1)}% · engine {applicationPredictions[act.targetServiceId].engine || 'baseline'}
                      </div>
                    )}
                    <div className="text-xs text-gray-400">
                      ETA: <span className="text-gray-200">{act.etaSeconds || 30}s</span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-gray-400 pt-1 border-t border-[#33353A]">
                      <span>Workload: <span className="font-mono text-white">{act.targetServiceId}</span></span>
                      <span>
                        Policy:{' '}
                        <span className={requiresApproval ? 'text-amber-300 font-semibold' : 'text-[#73BF69]'}>
                          {requiresApproval ? (isApproved ? 'Approved' : 'Approval Gate') : 'Autonomous'}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="pt-2">
                    {requiresApproval && !isApproved ? (
                      <button
                        onClick={() => handleGrantApproval(act.id, act.targetServiceId)}
                        disabled={loadingApprovalId === act.id}
                        className="w-full py-1.5 rounded text-xs font-semibold bg-[#232427] hover:bg-[#232427] text-amber-300 border border-[#FF9830] transition-all flex items-center justify-center space-x-1"
                      >
                        <Lock className="w-3 h-3" />
                        <span>APPROVE FIRST</span>
                      </button>
                    ) : isApplicationAction ? (
                      <div className="w-full py-1.5 rounded text-center text-xs font-semibold text-[#3C8BCE] border border-[#33353A]/60">
                        AGENT DISPATCH: POLL TO EXECUTE
                      </div>
                    ) : (
                      <button
                        onClick={() =>
                          handleExecute(
                            act.actionType,
                            act.targetServiceId,
                            act.id,
                            act.title,
                            requiresApproval
                          )
                        }
                        disabled={executingActionId === act.id}
                        className={`w-full py-1.5 rounded text-xs font-semibold border transition-all ${executingActionId === act.id
                            ? 'bg-[#3C8BCE] text-white border-[#3C8BCE]'
                            : 'bg-[#1D1D1F] hover:bg-[#2A2B2F] text-[#3C8BCE] border border-[#3C8BCE]'
                          }`}
                      >
                        {executingActionId === act.id ? 'EXECUTING...' : 'DISPATCH ACTION'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recovery History Audit Log */}
      <RecoveryHistorySection recoveryHistory={recoveryHistory} onRollback={handleRollback} />
    </div>
  );
};
