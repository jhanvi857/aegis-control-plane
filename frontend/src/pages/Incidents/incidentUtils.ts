import type { Microservice, PredictionOutput, RecoveryAction } from '../../types/telemetry';

export interface IncidentSummary {
  id: string;
  status: string;
  severity: string;
  rootCauseServiceId: string;
  rootCauseServiceName: string;
  blastRadiusCount: number;
  etaSeconds: number;
  detectedTime: string;
  prediction: PredictionOutput;
}

export function deriveSeverity(prediction: PredictionOutput): string {
  if (!prediction.incident && prediction.state !== 'incident') {
    return prediction.state === 'watch' ? 'MEDIUM' : 'Not available';
  }
  const score = prediction.failureProbability ?? 0;
  if (score >= 80) return 'CRITICAL';
  if (score >= 50) return 'HIGH';
  if (score >= 25) return 'MEDIUM';
  return 'LOW';
}

export function formatEtaSeconds(etaSeconds: number | undefined | null): string {
  if (etaSeconds === undefined || etaSeconds === null || etaSeconds < 0) {
    return 'unknown';
  }
  return `${etaSeconds}s`;
}

export function isActionDeclaredForService(
  services: Microservice[],
  serviceId: string,
  actionType: string
): boolean {
  const svc = services.find((s) => s.id === serviceId);
  if (!svc) return false;

  const fromStr = svc.capabilities
    ? svc.capabilities
        .split(',')
        .map((c) => c.trim().toUpperCase().replace(/-/g, '_'))
        .filter(Boolean)
    : [];
  const fromBinding = (svc.recoveryBinding?.allowedActions || []).map((a) =>
    a.trim().toUpperCase().replace(/-/g, '_')
  );
  const declared = new Set([...fromStr, ...fromBinding]);

  if (declared.size === 0) return false;

  const norm = actionType.trim().toUpperCase().replace(/-/g, '_');
  const alias =
    norm === 'SCALE'
      ? 'SCALE_UP'
      : norm === 'REROUTE'
      ? 'REROUTE_TRAFFIC'
      : norm === 'POOL_EXPAND'
      ? 'INCREASE_POOL'
      : norm;

  return declared.has(norm) || declared.has(alias);
}

export function filterActionsByCapabilities(
  services: Microservice[],
  actions: RecoveryAction[] | undefined
): RecoveryAction[] {
  if (!actions || actions.length === 0) return [];
  return actions.filter((action) =>
    isActionDeclaredForService(services, action.targetServiceId, action.actionType)
  );
}

export function buildIncidentList(
  latestPrediction: PredictionOutput,
  history: PredictionOutput[],
  lastBackendSync: string | null
): IncidentSummary[] {
  const items: IncidentSummary[] = [];
  const seenIds = new Set<string>();

  const pushPrediction = (pred: PredictionOutput, fallbackId: string) => {
    const isIncidentOrWatch = pred.incident === true || pred.state === 'incident' || pred.state === 'watch';
    if (!isIncidentOrWatch) return;

    const id = pred.recommendedActionId && pred.recommendedActionId !== 'act-none'
      ? pred.recommendedActionId
      : pred.rootCauseServiceId || fallbackId;

    if (!id || seenIds.has(id)) return;
    seenIds.add(id);

    const detectedTime =
      pred.rootCauseCandidates?.[0]?.anomalyOnset ||
      lastBackendSync ||
      'Not available';

    items.push({
      id,
      status: pred.state || (pred.incident ? 'incident' : 'nominal'),
      severity: deriveSeverity(pred),
      rootCauseServiceId: pred.rootCauseServiceId || 'Not available',
      rootCauseServiceName: pred.rootCauseServiceName || pred.rootCauseServiceId || 'Not available',
      blastRadiusCount: pred.blastRadius?.length ?? 0,
      etaSeconds: pred.estimatedFailureSec ?? -1,
      detectedTime,
      prediction: pred,
    });
  };

  pushPrediction(latestPrediction, 'current');
  history.forEach((pred, idx) => pushPrediction(pred, `hist-${idx}`));

  return items;
}
