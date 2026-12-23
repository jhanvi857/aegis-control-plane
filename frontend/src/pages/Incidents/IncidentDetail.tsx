import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  ShieldAlert,
  Lock,
  XCircle,
} from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { useAuthStore } from '../../store/useAuthStore';
import { TopologyGraph } from '../../components/TopologyGraph';
import { RecommendationCard } from '../../components/RecommendationCard';
import {
  type IncidentSummary,
  filterActionsByCapabilities,
  formatEtaSeconds,
} from './incidentUtils';

interface IncidentDetailProps {
  incident: IncidentSummary | null;
  incidentId: string;
}

export const IncidentDetail: React.FC<IncidentDetailProps> = ({ incident, incidentId }) => {
  const {
    services,
    activeFaults,
    recoveryHistory,
    executeRecoveryAction,
    approveAction,
    rejectAction,
    lastBackendSync,
  } = useTelemetryStore();
  const { user } = useAuthStore();

  const [approvedIds, setApprovedIds] = useState<Set<string>>(new Set());
  const [rejectedIds, setRejectedIds] = useState<Set<string>>(new Set());
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const prediction = incident?.prediction;
  const affectedNodes = useMemo(() => prediction?.affectedNodes || [], [prediction]);
  const blastRadiusIds = useMemo(() => prediction?.blastRadius || [], [prediction]);

  const rootCauseEta = useMemo(() => {
    if (!prediction) return -1;
    const rcNode = affectedNodes.find((n) => n.nodeId === prediction.rootCauseServiceId);
    if (rcNode && typeof rcNode.etaSeconds === 'number') {
      return rcNode.etaSeconds;
    }
    return typeof prediction.estimatedFailureSec === 'number'
      ? prediction.estimatedFailureSec
      : -1;
  }, [affectedNodes, prediction]);

  const sortedCandidates = useMemo(() => {
    if (!prediction?.rootCauseCandidates) return [];
    return [...prediction.rootCauseCandidates].sort((a, b) => b.rankingScore - a.rankingScore);
  }, [prediction]);

  const declaredActions = useMemo(
    () => filterActionsByCapabilities(services, prediction?.recommendedActions),
    [services, prediction]
  );

  // Build timeline: detected -> predicted -> approved -> executed -> verified
  const timeline = useMemo(() => {
    const targetName = incident?.rootCauseServiceName || '';
    const targetId = incident?.rootCauseServiceId || '';
    const matchingHistory = recoveryHistory.filter(
      (item) =>
        item.targetService === targetId ||
        item.targetService === targetName ||
        blastRadiusIds.includes(item.targetService)
    );
    const latestRec = matchingHistory[0];

    const detectedTs =
      prediction?.rootCauseCandidates?.[0]?.anomalyOnset ||
      activeFaults[0]?.startedAt ||
      lastBackendSync ||
      'Not available';

    const predictedTs =
      prediction && (prediction.incident || prediction.state === 'incident')
        ? lastBackendSync || detectedTs
        : 'Not available';

    const approvedTs = latestRec ? latestRec.timestamp : 'Pending';
    const executedTs = latestRec ? latestRec.timestamp : 'Pending';
    const verifiedTs =
      latestRec && latestRec.status === 'Verified'
        ? latestRec.timestamp
        : latestRec
        ? latestRec.status
        : 'Pending';

    return [
      {
        stage: 'Detected',
        completed: detectedTs !== 'Not available',
        detail: detectedTs,
      },
      {
        stage: 'Predicted',
        completed: predictedTs !== 'Not available',
        detail: predictedTs,
      },
      {
        stage: 'Approved',
        completed: Boolean(latestRec),
        detail: approvedTs,
      },
      {
        stage: 'Executed',
        completed: Boolean(latestRec),
        detail: latestRec ? `${latestRec.actionTitle} (${latestRec.timestamp})` : executedTs,
      },
      {
        stage: 'Verified',
        completed: latestRec?.status === 'Verified',
        detail: verifiedTs,
      },
    ];
  }, [incident, prediction, recoveryHistory, activeFaults, lastBackendSync, blastRadiusIds]);

  if (!incident || !prediction) {
    return (
      <div className="p-6 space-y-4 font-sans">
        <a
          href="#/incidents"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#3C8BCE] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] rounded px-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Incidents</span>
        </a>
        <div className="p-6 bg-[#232427] border border-[#33353A] rounded text-center space-y-2">
          <p className="text-sm font-semibold text-[#E5E7EB]">Incident not found</p>
          <p className="text-sm text-[#9CA3AF] font-mono">ID: {incidentId}</p>
        </div>
      </div>
    );
  }

  const isCritical = incident.severity === 'CRITICAL' || incident.severity === 'HIGH';

  return (
    <div className="p-6 space-y-6 font-sans">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#33353A] pb-4">
        <div className="space-y-1">
          <a
            href="#/incidents"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#3C8BCE] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] rounded"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Incidents</span>
          </a>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[20px] font-semibold text-[#E5E7EB] tracking-[-0.02em]">
              Incident: <span className="font-mono">{incident.rootCauseServiceName}</span>
            </h1>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-sm font-semibold uppercase border ${
                incident.status === 'incident'
                  ? 'bg-[#232427] text-[#F2495C] border-[#F2495C]/50'
                  : 'bg-[#232427] text-[#FF9830] border-[#FF9830]/50'
              }`}
            >
              <ShieldAlert className="w-3 h-3" />
              {incident.status}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-sm font-semibold uppercase border ${
                isCritical
                  ? 'bg-[#232427] text-[#F2495C] border-[#F2495C]/50'
                  : 'bg-[#232427] text-[#FF9830] border-[#FF9830]/50'
              }`}
            >
              <AlertTriangle className="w-3 h-3" />
              {incident.severity}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4 bg-[#232427] border border-[#33353A] rounded px-4 py-2">
          <div className="flex items-center gap-1.5 text-sm">
            <Clock className="w-3.5 h-3.5 text-[#FF9830]" />
            <span className="text-[#9CA3AF] uppercase text-sm font-semibold">Time to Failure:</span>
            <span className="font-mono font-semibold text-[#E5E7EB]">
              {formatEtaSeconds(rootCauseEta)}
            </span>
          </div>
          <div className="h-4 w-px bg-[#33353A]" />
          <div className="text-sm">
            <span className="text-[#9CA3AF] uppercase text-sm font-semibold mr-1.5">Detected:</span>
            <span className="font-mono text-[#E5E7EB]">{incident.detectedTime}</span>
          </div>
        </div>
      </div>

      {/* Middle: Blast Radius Graph + Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Blast Radius Graph */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-[#232427] border border-[#33353A] rounded p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#33353A] pb-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#3C8BCE]" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-[#E5E7EB]">
                  Blast Radius Topology ({blastRadiusIds.length} affected)
                </h2>
              </div>
              <span className="text-sm font-mono text-[#9CA3AF]">
                Root: {incident.rootCauseServiceId}
              </span>
            </div>

            <TopologyGraph
              height="380px"
              showMiniMap={false}
              showControls={true}
              showTopologySelector={false}
              highlightedNodeIds={blastRadiusIds}
              rootCauseNodeId={incident.rootCauseServiceId}
            />

            {affectedNodes.length > 0 && (
              <div className="border-t border-[#33353A] pt-3">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-[#9CA3AF] mb-2">
                  Per-Service ETA &amp; Risk
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {affectedNodes.map((node) => (
                    <div
                      key={node.nodeId}
                      className="flex items-center justify-between p-2 rounded bg-[#1D1D1F] border border-[#33353A] text-sm"
                    >
                      <span className="font-mono text-[#E5E7EB] truncate">{node.nodeId}</span>
                      <div className="flex items-center gap-3 font-mono text-sm">
                        <span className="text-[#9CA3AF]">hop {node.hopDistance}</span>
                        <span className="text-[#FF9830]">
                          ETA: {formatEtaSeconds(node.etaSeconds)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Side: Root Cause Ranking + Recommended Actions */}
        <div className="lg:col-span-5 space-y-4">
          {/* Evidence */}
          <div className="bg-[#232427] border border-[#33353A] rounded p-4 space-y-2.5">
            <h2 className="text-sm font-medium text-[#E5E7EB] border-b border-[#33353A] pb-2">
              Evidence
            </h2>
            <p className="text-sm text-[#9CA3AF]">
              {prediction.rootCauseReason || 'No evidence summary available.'}
            </p>
            {prediction.evidence && Object.keys(prediction.evidence).length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(prediction.evidence).map(([metric, value]) => (
                  <div
                    key={metric}
                    className="p-2 rounded bg-[#1D1D1F] border border-[#33353A] flex items-center justify-between text-sm"
                  >
                    <span className="text-[#9CA3AF] truncate">{metric}</span>
                    <span className="font-mono text-[#E5E7EB]">
                      {typeof value === 'number' ? value.toFixed(2) : String(value)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {sortedCandidates.some((c) => c.evidence && c.evidence.length > 0) && (
              <div className="space-y-1.5 pt-1">
                {sortedCandidates.flatMap((c) =>
                  (c.evidence || []).map((ev, idx) => (
                    <div
                      key={`${c.serviceId}-${ev.metric}-${idx}`}
                      className="p-2 rounded bg-[#1D1D1F] border border-[#33353A] flex items-center justify-between text-sm"
                    >
                      <span className="font-mono text-[#9CA3AF]">
                        {c.serviceId} · {ev.metric}
                      </span>
                      <span className="font-mono text-[#E5E7EB]">
                        {ev.value}
                        {ev.unit ? ` ${ev.unit}` : ''}
                        {ev.threshold !== undefined ? ` (limit ${ev.threshold})` : ''}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Root Cause Ranking */}
          <div className="bg-[#232427] border border-[#33353A] rounded p-4 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#E5E7EB] border-b border-[#33353A] pb-2">
              Root Cause Ranking
            </h2>

            {sortedCandidates.length === 0 ? (
              <div className="text-sm text-[#9CA3AF] space-y-1">
                <div className="font-mono text-[#E5E7EB]">
                  {incident.rootCauseServiceName !== 'Not available'
                    ? incident.rootCauseServiceName
                    : 'Not available'}
                </div>
                <p>{prediction.rootCauseReason || 'Not available'}</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {sortedCandidates.map((cand, idx) => (
                  <div
                    key={`${cand.serviceId}-${idx}`}
                    className="p-3 rounded bg-[#1D1D1F] border border-[#33353A] space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-semibold text-[#E5E7EB]">
                        #{idx + 1} {cand.serviceId}
                      </span>
                      <span className="font-mono text-sm text-[#3C8BCE]">
                        score {cand.rankingScore.toFixed(2)}
                      </span>
                    </div>
                    <div className="text-sm text-[#9CA3AF]">
                      Fault: <span className="font-mono text-[#E5E7EB]">{cand.faultFamily || 'Not available'}</span>
                      {' · '}
                      Uncertainty: <span className="font-mono text-[#FF9830]">{cand.uncertainty || 'Not available'}</span>
                    </div>
                    <p className="text-sm text-[#E5E7EB]">{cand.explanation || 'Not available'}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Suggested Action & Approve / Reject */}
          <div className="bg-[#232427] border border-[#33353A] rounded p-4 space-y-3">
            <h2 className="text-sm font-medium text-[#E5E7EB] border-b border-[#33353A] pb-2">
              Suggested action
            </h2>

            {actionFeedback && (
              <div className="p-2 rounded bg-[#1D1D1F] border border-[#33353A] text-sm text-[#E5E7EB]">
                {actionFeedback}
              </div>
            )}

            {declaredActions.length === 0 ? (
              <div className="space-y-2 text-sm text-[#9CA3AF]">
                <p>{prediction.recommendedAction || 'No suggested action available.'}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {declaredActions.map((action) => {
                  const isApproved = approvedIds.has(action.id);
                  const isRejected = rejectedIds.has(action.id);
                  return (
                    <div key={action.id} className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-mono text-[#9CA3AF]">
                          {action.targetServiceId} · {action.actionType}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isRejected}
                            onClick={async () => {
                              try {
                                await rejectAction(action.id, action.targetServiceId);
                                setRejectedIds((prev) => new Set(prev).add(action.id));
                                setActionFeedback(`Rejected ${action.title}.`);
                              } catch (err) {
                                setActionFeedback(`Reject failed: ${err instanceof Error ? err.message : err}`);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-sm font-medium bg-[#1D1D1F] hover:bg-[#2A2B2F] border border-[#33353A] text-[#E5E7EB] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                          >
                            <XCircle className="w-3.5 h-3.5 text-[#F2495C]" />
                            <span>{isRejected ? 'Rejected' : 'Reject'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isApproved || isRejected}
                            onClick={async () => {
                              try {
                                await approveAction(
                                  action.id,
                                  action.targetServiceId,
                                  action.actionType,
                                  user?.email || 'operator'
                                );
                                setApprovedIds((prev) => new Set(prev).add(action.id));
                                setActionFeedback(`Approved ${action.title}.`);
                              } catch (err) {
                                setActionFeedback(`Approve failed: ${err instanceof Error ? err.message : err}`);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-sm font-semibold bg-[#3C8BCE] hover:bg-[#4E99D9] text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>{isApproved ? 'Approved' : 'Approve'}</span>
                          </button>
                        </div>
                      </div>
                      <RecommendationCard
                        title={action.title}
                        description={action.description}
                        targetService={action.targetServiceId}
                        confidence={action.confidence}
                        actionType={action.actionType}
                        riskLevel={action.riskLevel}
                        requiresApproval={action.requiresApproval && !isApproved}
                        faultFamily={action.faultFamily}
                        onExecute={() =>
                          executeRecoveryAction(
                            action.actionType,
                            action.targetServiceId,
                            action.title,
                            true
                          )
                        }
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Verification Result */}
          {(() => {
            const latestVerification = recoveryHistory.find(
              (item) =>
                item.targetService === incident.rootCauseServiceId ||
                item.targetService === incident.rootCauseServiceName ||
                blastRadiusIds.includes(item.targetService)
            );
            return (
              <div className="bg-[#232427] border border-[#33353A] rounded p-4 space-y-2">
                <h2 className="text-sm font-medium text-[#E5E7EB] border-b border-[#33353A] pb-2">
                  Verification result
                </h2>
                {!latestVerification ? (
                  <p className="text-sm text-[#9CA3AF]">
                    Pending — no recovery execution recorded for this incident yet.
                  </p>
                ) : (
                  <div className="space-y-1 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-[#9CA3AF]">Status</span>
                      <span className="font-mono font-medium text-[#E5E7EB]">
                        {latestVerification.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#9CA3AF]">Action</span>
                      <span className="font-mono text-[#E5E7EB]">
                        {latestVerification.actionTitle}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#9CA3AF]">Risk delta</span>
                      <span className="font-mono text-[#E5E7EB]">
                        {latestVerification.riskBefore}% -&gt; {latestVerification.riskAfter}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#9CA3AF]">Duration</span>
                      <span className="font-mono text-[#9CA3AF]">
                        {latestVerification.duration || 'pending'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Bottom: Incident Lifecycle Timeline */}
      <div className="bg-[#232427] border border-[#33353A] rounded p-4 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#E5E7EB] border-b border-[#33353A] pb-2">
          Incident &amp; Recovery Timeline
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {timeline.map((step) => (
            <div
              key={step.stage}
              className={`p-3 rounded border ${
                step.completed
                  ? 'bg-[#232427] border-[#73BF69]/40'
                  : 'bg-[#1D1D1F] border-[#33353A]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-semibold text-[#E5E7EB]">{step.stage}</span>
                {step.completed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#73BF69]" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-[#9CA3AF]" />
                )}
              </div>
              <div className="font-mono text-sm text-[#9CA3AF] truncate" title={step.detail}>
                {step.detail}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
