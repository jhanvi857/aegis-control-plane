import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BrainCircuit, CheckCircle2, ChevronRight, ShieldAlert } from 'lucide-react';
import { useTelemetryStore, getMLPrediction } from '../../store/useTelemetryStore';
import { predictionApi } from '../../api/prediction';
import type { PredictionOutput } from '../../types/telemetry';
import { EmptyOnboardingCard } from '../../components/EmptyOnboardingCard';
import { Predictions } from '../Predictions/Predictions';
import { IncidentDetail } from './IncidentDetail';
import { buildIncidentList, formatEtaSeconds } from './incidentUtils';

interface IncidentsProps {
  incidentId?: string;
}

export const Incidents: React.FC<IncidentsProps> = ({ incidentId }) => {
  const { services, activeFaults, lastBackendSync } = useTelemetryStore();
  const [history, setHistory] = useState<PredictionOutput[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'list' | 'analytics'>('list');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    predictionApi
      .getPredictionHistory()
      .then((items) => {
        if (mounted && Array.isArray(items)) {
          setHistory(items);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to load incident history');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const latestPrediction = getMLPrediction(services, activeFaults);

  const incidents = useMemo(
    () => buildIncidentList(latestPrediction, history, lastBackendSync),
    [latestPrediction, history, lastBackendSync]
  );

  if (incidentId) {
    const matched =
      incidents.find((item) => item.id === incidentId) ||
      (incidentId === 'current' ? incidents[0] ?? null : null);
    return <IncidentDetail incident={matched} incidentId={incidentId} />;
  }

  return (
    <div className="p-6 space-y-6 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2635] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-[#38BDF8]" />
            <h1 className="text-[22px] font-semibold text-[#E6EDF7] tracking-[-0.02em]">
              Incidents &amp; Root Cause Diagnostics
            </h1>
          </div>
          <p className="text-xs text-[#8B97AB] mt-0.5">
            Active and recent incidents, blast radius impact, and service-level anomaly detection
          </p>
        </div>

        <div className="flex items-center bg-[#121722] border border-[#1E2635] rounded p-0.5">
          <button
            type="button"
            onClick={() => setActiveView('list')}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              activeView === 'list'
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/50'
                : 'text-[#8B97AB] hover:text-[#E6EDF7]'
            }`}
          >
            Incident List ({incidents.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView('analytics')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              activeView === 'analytics'
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/50'
                : 'text-[#8B97AB] hover:text-[#E6EDF7]'
            }`}
          >
            <BrainCircuit className="w-3.5 h-3.5" />
            <span>Prediction &amp; RCA</span>
          </button>
        </div>
      </div>

      {services.length === 0 && (
        <EmptyOnboardingCard
          title="No services registered"
          description="Connect telemetry and register services before incidents and root-cause rankings can be detected."
        />
      )}

      {activeView === 'analytics' ? (
        <Predictions />
      ) : (
        <div className="space-y-4">
          {error && (
            <div className="p-3 rounded border border-[#EF4444]/50 bg-[#EF4444]/10 text-xs text-[#EF4444]">
              {error}
            </div>
          )}

          {loading && incidents.length === 0 ? (
            <div className="p-6 bg-[#121722] border border-[#1E2635] rounded text-xs text-[#8B97AB]">
              Loading incidents...
            </div>
          ) : incidents.length === 0 ? (
            <div className="p-8 bg-[#121722] border border-[#1E2635] rounded text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-[#22C55E] mx-auto" />
              <div className="text-sm font-semibold text-[#E6EDF7]">No active incidents</div>
              <p className="text-xs text-[#8B97AB]">
                No service-level incidents or watch states are currently reported.
              </p>
            </div>
          ) : (
            <div className="bg-[#121722] border border-[#1E2635] rounded overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#E6EDF7] divide-y divide-[#1E2635]">
                  <thead className="bg-[#0B0E14] text-[11px] font-semibold text-[#8B97AB] uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-3 py-3">Severity</th>
                      <th className="px-3 py-3">Root Cause Service</th>
                      <th className="px-3 py-3">Blast Radius</th>
                      <th className="px-3 py-3">ETA</th>
                      <th className="px-3 py-3">Detected Time</th>
                      <th className="px-4 py-3 text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2635]">
                    {incidents.map((item) => {
                      const isCritical = item.severity === 'CRITICAL' || item.severity === 'HIGH';
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-[#181F2E] transition-colors cursor-pointer"
                          onClick={() => {
                            window.location.hash = `#/incidents/${encodeURIComponent(item.id)}`;
                          }}
                        >
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                                item.status === 'incident'
                                  ? 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/50'
                                  : 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50'
                              }`}
                            >
                              <ShieldAlert className="w-3 h-3" />
                              {item.status}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`font-mono text-[11px] font-semibold ${
                                isCritical ? 'text-[#EF4444]' : 'text-[#F59E0B]'
                              }`}
                            >
                              {item.severity}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-[#E6EDF7]">
                            {item.rootCauseServiceName}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-[#E6EDF7]">
                            {item.blastRadiusCount}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-[#F59E0B]">
                            {formatEtaSeconds(item.etaSeconds)}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-[#8B97AB]">
                            {item.detectedTime}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <a
                              href={`#/incidents/${encodeURIComponent(item.id)}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#38BDF8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded px-1"
                            >
                              <span>Inspect</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
