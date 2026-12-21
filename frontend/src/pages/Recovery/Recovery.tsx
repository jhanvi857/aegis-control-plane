import React, { useState, useEffect } from 'react';
import { useTelemetryStore, getMLPrediction, calculateSystemRisk } from '../../store/useTelemetryStore';
import { useAuthStore } from '../../store/useAuthStore';
import { recoveryApi } from '../../api/recovery';
import { appsApi } from '../../api/apps';
import { EmptyOnboardingCard } from '../../components/EmptyOnboardingCard';
import type { RecoveryAction } from '../../types/telemetry';
import {
  ShieldCheck,
  RotateCcw,
  PlusCircle,
  Database,
  Zap,
  History,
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
    if (norm.includes('scale')) return <PlusCircle className="w-3.5 h-3.5 text-[#38BDF8]" />;
    if (norm.includes('pool')) return <Database className="w-3.5 h-3.5 text-[#38BDF8]" />;
    if (norm.includes('flush')) return <Zap className="w-3.5 h-3.5 text-[#22C55E]" />;
    if (norm.includes('reroute') || norm.includes('isolate')) return <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B]" />;
    return <RotateCcw className="w-3.5 h-3.5 text-[#F59E0B]" />;
  };

  // Only dispatch actions returned by the backend decision service.
  const heroAction = activeRecommendations[0] || null;

  return (
    <div className="p-6 space-y-6 font-sans">
      {/* Header */}
      <div className="border-b border-[#1E2635] pb-4">
        <div className="flex items-center space-x-2">
          <ShieldCheck className="w-5 h-5 text-[#38BDF8]" />
          <h1 className="text-[24px] font-semibold text-white tracking-[-0.025em] leading-[32px]">
            Automated Incident Response & Recovery
          </h1>
        </div>
        <p className="text-[12px] text-gray-400 font-normal leading-[18px]">
          Dependency-ordered autonomous recovery execution with authority boundary gating and SLA verification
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
          className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
            statusMessage.type === 'success'
              ? 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]'
              : 'bg-[#38BDF8]/20 border-[#EF4444]/50 text-[#38BDF8]'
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
      <div className="p-4 bg-[#38BDF8]/20 border border-[#38BDF8] rounded-lg space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-[11px] font-semibold text-[#38BDF8] uppercase tracking-[0.07em]">
            <ShieldAlert className="w-4 h-4" />
            <span>
              AEGIS DECISION ENGINE: {prediction.faultFamily ? `${prediction.faultFamily.toUpperCase()} REMEDIATION` : 'REMEDIATION PROPOSAL'}
            </span>
          </div>

          <div className="flex items-center space-x-2">
            {prediction.faultFamily && (
              <span className="text-[10px] font-mono bg-[#121722] border border-[#38BDF8] text-[#38BDF8] px-2 py-0.5 rounded">
                FAMILY: {prediction.faultFamily.toUpperCase()}
              </span>
            )}
            <span className="text-[10px] font-semibold tracking-[0.04em] uppercase bg-[#38BDF8] text-white px-2 py-0.5 rounded">
              CONFIDENCE: {prediction.confidence.toFixed(1)}%
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-semibold text-white mb-1">
              {heroAction.title}
            </h2>
            <p className="text-[12px] text-gray-300 font-normal leading-[18px]">
              Target workload: <span className="font-mono font-semibold text-white">{prediction.rootCauseServiceName || heroAction.targetServiceId}</span>. {heroAction.description || prediction.rootCauseReason}. Current risk score: {risk}%; recovery outcome requires post-action verification.
            </p>
          </div>

          {heroAction.requiresApproval && !approvedActionIds.has(heroAction.id) ? (
            <div className="flex items-center space-x-2">
              <button
                onClick={() => handleRejectAction(heroAction.id, heroAction.targetServiceId)}
                disabled={loadingApprovalId === heroAction.id}
                className="px-3 py-2 rounded-md text-xs font-semibold border border-gray-600 hover:border-gray-400 text-gray-300 transition-all flex items-center space-x-1"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>REJECT</span>
              </button>
              <button
                onClick={() => handleGrantApproval(heroAction.id, heroAction.targetServiceId, heroAction.actionType)}
                disabled={loadingApprovalId === heroAction.id}
                className="px-4 py-2 rounded-md text-xs font-semibold bg-[#38BDF8]/40 hover:bg-[#38BDF8]/70 text-amber-300 border border-[#F59E0B] transition-all flex items-center space-x-2 shadow-sm"
              >
                {loadingApprovalId === heroAction.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span className="text-[10px] uppercase tracking-[0.04em]">APPROVE ACTION FIRST</span>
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
              className={`px-4 py-2 rounded-md text-xs font-semibold transition-all flex items-center space-x-2 shadow-sm ${
                executingActionId === heroAction.id || executingActionId === heroAction.title
                  ? 'bg-[#38BDF8] text-white border border-[#38BDF8]'
                  : 'bg-[#38BDF8] hover:bg-[#0EA5E9] text-white border border-[#38BDF8]'
              }`}
            >
              {executingActionId === heroAction.id || executingActionId === heroAction.title ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                  <span className="text-[10px] uppercase tracking-[0.04em]">EXECUTING INTERVENTION...</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5" />
                  <span className="text-[10px] uppercase tracking-[0.04em]">EXECUTE AEGIS INTERVENTION</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
      ) : (
        <div className="rounded-lg border border-amber-700/50 bg-amber-950/20 px-4 py-3 text-xs text-amber-200" role="status">
          {!hasFreshData
            ? 'No fresh telemetry is available. Recovery recommendations are withheld until current service evidence arrives.'
            : 'No active incident or backend recovery recommendation is available from current telemetry.'}
        </div>
      )}

      {/* Authority Boundary / Human Approval Gate */}
      <div className="p-4 bg-[#121722] border border-[#F59E0B]/60 rounded-lg space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-[#38BDF8]/30 text-[#F59E0B] border border-[#F59E0B]/70 rounded-md">
              <Lock className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-semibold text-[11px] uppercase tracking-[0.07em] text-amber-300">
                  AUTHORITY BOUNDARY GATE
                </span>
                <span className="text-[10px] bg-[#38BDF8]/30 text-[#F59E0B] border border-[#38BDF8] px-1.5 py-0.5 rounded font-semibold tracking-[0.04em] uppercase">
                  POLICY: MEDIUM & HIGH RISK REQUIRE APPROVAL
                </span>
              </div>
              <p className="text-[12px] text-gray-400 font-normal leading-[18px] mt-0.5">
                Destructive or topology-altering actions require operator sign-off before orchestrator dispatch.
              </p>
            </div>
          </div>
        </div>

        {/* Pending Approval Items List */}
        {pendingApprovals.length === 0 ? (
          <div className="p-3 bg-[#0B0E14] border border-[#1E2635] rounded-md text-xs text-gray-400 flex items-center justify-between">
            <span>No pending high-risk plans waiting for operator approval. Low-risk remediations execute autonomously.</span>
            <span className="text-[10px] font-mono text-[#22C55E]">GATE CLEAR</span>
          </div>
        ) : (
          <div className="space-y-2">
            {pendingApprovals.map((plan) => {
              const isApproved = approvedActionIds.has(plan.id);
              return (
                <div
                  key={plan.id}
                  className="p-3 bg-[#0B0E14] border border-[#F59E0B]/40 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center space-x-2">
                      <span className="font-semibold text-white">{plan.title}</span>
                      <span className="text-[10px] font-mono bg-[#38BDF8]/30 text-amber-300 px-1.5 py-0.2 rounded border border-[#F59E0B]/50 uppercase">
                        {plan.riskLevel || 'HIGH'} RISK
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400">{plan.description}</p>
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
                          onClick={() => handleRejectAction(plan.id, plan.targetServiceId)}
                          disabled={loadingApprovalId === plan.id}
                          className="px-2.5 py-1 rounded text-xs font-semibold border border-gray-600 hover:border-gray-400 text-gray-300 transition-all flex items-center space-x-1"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>REJECT</span>
                        </button>
                        <button
                          onClick={() => handleGrantApproval(plan.id, plan.targetServiceId, plan.actionType)}
                          disabled={loadingApprovalId === plan.id}
                          className="px-3 py-1 rounded text-xs font-semibold bg-[#38BDF8]/40 hover:bg-[#38BDF8]/70 text-amber-300 border border-[#F59E0B] transition-all flex items-center space-x-1"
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

      {/* Dynamic Incident Remediation Actions (Replacing static cards) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <h3 className="text-[11px] font-semibold text-gray-300 uppercase tracking-[0.07em] leading-[16px]">
              INCIDENT REMEDIATION CANDIDATES
            </h3>
            <span className="text-[10px] text-gray-400">
              (Derived by Python Decision Engine from observed telemetry)
            </span>
          </div>

          <div className="flex items-center space-x-2 text-xs">
            <span className="text-gray-400">Target Workload:</span>
            <select
              value={selectedTargetId}
              onChange={(e) => setSelectedTargetId(e.target.value)}
              className="bg-[#0B0E14] border border-[#1E2635] text-gray-200 text-xs rounded px-2.5 py-1 focus:outline-none focus:border-[#38BDF8]"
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
          <div className="p-8 bg-[#121722] border border-[#1E2635] rounded-lg text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-[#22C55E] mx-auto" />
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
                  ? 'border-[#EF4444]/60 text-[#38BDF8]'
                  : act.riskLevel === 'MEDIUM'
                  ? 'border-[#F59E0B]/60 text-amber-300'
                  : 'border-[#22C55E]/60 text-[#22C55E]';

              return (
                <div
                  key={act.id}
                  className="p-4 bg-[#121722] border border-[#1E2635] hover:border-[#2C374D] rounded-lg flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        {getActionIcon(act.actionType)}
                        <span className="font-semibold text-xs text-white">{act.title}</span>
                      </div>
                      <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border uppercase ${riskColor}`}>
                        {act.riskLevel || 'LOW'}
                      </span>
                    </div>

                    <p className="text-[11px] text-gray-400 font-normal leading-[16px]">
                      {act.description}
                    </p>
                    {act.evidence && act.evidence.length > 0 && (
                      <div className="text-[10px] text-gray-400 space-y-0.5">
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
                      <div className="text-[10px] text-gray-400">
                        Expected effect: <span className="text-gray-200">{act.expectedEffect}</span>
                      </div>
                    )}
                    {isApplicationAction && applicationPredictions[act.targetServiceId] && (
                      <div className="text-[10px] text-cyan-300">
                        Prediction: {applicationPredictions[act.targetServiceId].state || 'unknown'} · risk {applicationPredictions[act.targetServiceId].failureProbability.toFixed(1)}% · engine {applicationPredictions[act.targetServiceId].engine || 'baseline'}
                      </div>
                    )}
                    <div className="text-[10px] text-gray-400">
                      ETA: <span className="text-gray-200">{act.etaSeconds || 30}s</span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-gray-400 pt-1 border-t border-[#1E2635]">
                      <span>Workload: <span className="font-mono text-white">{act.targetServiceId}</span></span>
                      <span>
                        Policy:{' '}
                        <span className={requiresApproval ? 'text-amber-300 font-semibold' : 'text-[#22C55E]'}>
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
                        className="w-full py-1.5 rounded-md text-xs font-semibold bg-[#38BDF8]/30 hover:bg-[#38BDF8]/60 text-amber-300 border border-[#F59E0B] transition-all flex items-center justify-center space-x-1"
                      >
                        <Lock className="w-3 h-3" />
                        <span>APPROVE FIRST</span>
                      </button>
                    ) : isApplicationAction ? (
                      <div className="w-full py-1.5 rounded-md text-center text-[10px] font-semibold text-cyan-300 border border-cyan-700/60">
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
                        className={`w-full py-1.5 rounded-md text-xs font-semibold border transition-all ${
                          executingActionId === act.id
                            ? 'bg-[#38BDF8] text-white border-[#38BDF8]'
                            : 'bg-[#0B0E14] hover:bg-[#181F2E] text-[#38BDF8] border border-[#38BDF8]'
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
      <div className="p-4 bg-[#121722] border border-[#1E2635] rounded-lg space-y-3">
        <div className="flex items-center space-x-2 border-b border-[#1E2635] pb-2.5">
          <History className="w-4 h-4 text-gray-400" />
          <h3 className="text-[11px] font-semibold text-gray-300 uppercase tracking-[0.07em] leading-[16px]">
            REMEDIATION EXECUTION HISTORY & AUDIT LOG
          </h3>
        </div>

        <div className="space-y-1.5">
          {recoveryHistory.length === 0 ? (
            <div className="p-4 text-center text-gray-500 text-xs">
              No recovery actions executed during current session.
            </div>
          ) : (
            recoveryHistory.map((item) => (
              <div
                key={item.id}
                className="p-2.5 bg-[#0B0E14] border border-[#1E2635] rounded-md flex items-center justify-between text-xs"
              >
                <div className="flex items-center space-x-3">
                  <span className="font-mono text-gray-500 text-[10px]">{item.timestamp}</span>
                  <span className="font-semibold text-gray-100">{item.actionTitle}</span>
                  <span className="font-mono text-[10px] text-gray-400">({item.targetService})</span>
                </div>

                <div className="flex items-center space-x-3">
                  <span className="text-gray-400 text-[11px]">
                    Risk: <span className="font-mono text-[#EF4444]">{item.riskBefore}%</span> {'->'}{' '}
                    <span className="font-mono text-[#22C55E]">{item.riskAfter}%</span>
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded font-semibold tracking-[0.04em] uppercase border ${
                      item.status === 'Verified' || item.status === 'Completed'
                        ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/50'
                        : item.status === 'Verifying'
                        ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50 animate-pulse'
                        : item.status === 'RolledBack'
                        ? 'bg-[#38BDF8]/40/20 text-[#38BDF8] border-[#38BDF8]/50'
                        : 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/50'
                    }`}
                  >
                    {item.status} ({item.duration || 'pending'})
                  </span>
                  {(item.status === 'Verified' || item.status === 'Completed') && item.actionTitle.toLowerCase().includes('scale') && (
                    <button
                      onClick={() => handleRollback(item.id)}
                      className="px-2 py-0.5 bg-[#1F1F23] hover:bg-[#2A2A30] text-gray-300 border border-[#3A3A42] rounded text-[10px] font-semibold tracking-wider uppercase transition-colors"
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
    </div>
  );
};
