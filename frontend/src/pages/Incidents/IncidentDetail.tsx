import React, { useMemo } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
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
    lastBackendSync,
  } = useTelemetryStore();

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
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#38BDF8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded px-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Incidents</span>
        </a>
        <div className="p-6 bg-[#121722] border border-[#1E2635] rounded text-center space-y-2">
          <p className="text-sm font-semibold text-[#E6EDF7]">Incident not found</p>
          <p className="text-xs text-[#8B97AB] font-mono">ID: {incidentId}</p>
        </div>
      </div>
    );
  }

  const isCritical = incident.severity === 'CRITICAL' || incident.severity === 'HIGH';

  return (
    <div className="p-6 space-y-6 font-sans">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2635] pb-4">
        <div className="space-y-1">
          <a
            href="#/incidents"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#38BDF8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Incidents</span>
          </a>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[20px] font-semibold text-[#E6EDF7] tracking-[-0.02em]">
              Incident: <span className="font-mono">{incident.rootCauseServiceName}</span>
            </h1>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                incident.status === 'incident'
                  ? 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/50'
                  : 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50'
              }`}
            >
              <ShieldAlert className="w-3 h-3" />
              {incident.status}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                isCritical
                  ? 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/50'
                  : 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50'
              }`}
            >
              <AlertTriangle className="w-3 h-3" />
              {incident.severity}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4 bg-[#121722] border border-[#1E2635] rounded px-4 py-2">
          <div className="flex items-center gap-1.5 text-xs">
            <Clock className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span className="text-[#8B97AB] uppercase text-[10px] font-semibold">Time to Failure:</span>
            <span className="font-mono font-semibold text-[#E6EDF7]">
              {formatEtaSeconds(rootCauseEta)}
            </span>
          </div>
          <div className="h-4 w-px bg-[#1E2635]" />
          <div className="text-xs">
            <span className="text-[#8B97AB] uppercase text-[10px] font-semibold mr-1.5">Detected:</span>
            <span className="font-mono text-[#E6EDF7]">{incident.detectedTime}</span>
          </div>
        </div>
      </div>

      {/* Middle: Blast Radius Graph + Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Blast Radius Graph */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-[#121722] border border-[#1E2635] rounded p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#1E2635] pb-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#38BDF8]" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7]">
                  Blast Radius Topology ({blastRadiusIds.length} affected)
                </h2>
              </div>
              <span className="text-[11px] font-mono text-[#8B97AB]">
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
              <div className="border-t border-[#1E2635] pt-3">
                <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#8B97AB] mb-2">
                  Per-Service ETA &amp; Risk
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {affectedNodes.map((node) => (
                    <div
                      key={node.nodeId}
                      className="flex items-center justify-between p-2 rounded bg-[#0B0E14] border border-[#1E2635] text-xs"
                    >
                      <span className="font-mono text-[#E6EDF7] truncate">{node.nodeId}</span>
                      <div className="flex items-center gap-3 font-mono text-[11px]">
                        <span className="text-[#8B97AB]">hop {node.hopDistance}</span>
                        <span className="text-[#F59E0B]">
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
          {/* Root Cause Ranking */}
          <div className="bg-[#121722] border border-[#1E2635] rounded p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7] border-b border-[#1E2635] pb-2">
              Root Cause Ranking
            </h2>

            {sortedCandidates.length === 0 ? (
              <div className="text-xs text-[#8B97AB] space-y-1">
                <div className="font-mono text-[#E6EDF7]">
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
                    className="p-3 rounded bg-[#0B0E14] border border-[#1E2635] space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[#E6EDF7]">
                        #{idx + 1} {cand.serviceId}
                      </span>
                      <span className="font-mono text-[11px] text-[#38BDF8]">
                        score {cand.rankingScore.toFixed(2)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#8B97AB]">
                      Fault: <span className="font-mono text-[#E6EDF7]">{cand.faultFamily || 'Not available'}</span>
                      {' · '}
                      Uncertainty: <span className="font-mono text-[#F59E0B]">{cand.uncertainty || 'Not available'}</span>
                    </div>
                    <p className="text-xs text-[#E6EDF7]">{cand.explanation || 'Not available'}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recommended Actions (filtered to declared capabilities) */}
          <div className="bg-[#121722] border border-[#1E2635] rounded p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7] border-b border-[#1E2635] pb-2">
              Recommended Actions (Declared Capabilities Only)
            </h2>

            {declaredActions.length === 0 ? (
              <p className="text-xs text-[#8B97AB]">
                No recommended actions match the declared capabilities for the affected services.
              </p>
            ) : (
              <div className="space-y-3">
                {declaredActions.map((action) => (
                  <RecommendationCard
                    key={action.id}
                    title={action.title}
                    description={action.description}
                    targetService={action.targetServiceId}
                    confidence={action.confidence}
                    actionType={action.actionType}
                    riskLevel={action.riskLevel}
                    requiresApproval={action.requiresApproval}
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
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom: Incident Lifecycle Timeline */}
      <div className="bg-[#121722] border border-[#1E2635] rounded p-4 space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7] border-b border-[#1E2635] pb-2">
          Incident &amp; Recovery Timeline
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {timeline.map((step) => (
            <div
              key={step.stage}
              className={`p-3 rounded border ${
                step.completed
                  ? 'bg-[#22C55E]/10 border-[#22C55E]/40'
                  : 'bg-[#0B0E14] border-[#1E2635]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-[#E6EDF7]">{step.stage}</span>
                {step.completed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-[#8B97AB]" />
                )}
              </div>
              <div className="font-mono text-[11px] text-[#8B97AB] truncate" title={step.detail}>
                {step.detail}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
