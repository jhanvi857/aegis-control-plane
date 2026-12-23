import React, { useEffect, useMemo, useState } from 'react';
import { BrainCircuit, CheckCircle2, ChevronRight, ShieldAlert } from 'lucide-react';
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
    <div className="p-6 space-y-5 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#33353A] pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#E5E7EB]">Incidents</h1>
          <p className="text-sm text-[#9CA3AF] mt-0.5">
            Active and recent incidents, blast radius impact, and root-cause diagnostics
          </p>
        </div>

        <div className="flex items-center bg-[#232427] border border-[#33353A] rounded p-0.5">
          <button
            type="button"
            onClick={() => setActiveView('list')}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
              activeView === 'list'
                ? 'bg-[#232427] text-[#3C8BCE]'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            Incidents ({incidents.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView('analytics')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
              activeView === 'analytics'
                ? 'bg-[#232427] text-[#3C8BCE]'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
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
            <div className="p-3 rounded border border-[#F2495C]/50 bg-[#232427] text-xs text-[#F2495C]">
              {error}
            </div>
          )}

          {loading && incidents.length === 0 ? (
            <div className="p-6 bg-[#232427] border border-[#33353A] rounded text-xs text-[#9CA3AF]">
              Loading incidents...
            </div>
          ) : incidents.length === 0 ? (
            <div className="p-8 bg-[#232427] border border-[#33353A] rounded text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-[#73BF69] mx-auto" />
              <div className="text-sm font-semibold text-[#E5E7EB]">No active incidents</div>
              <p className="text-xs text-[#9CA3AF]">
                No service-level incidents or watch states are currently reported.
              </p>
            </div>
          ) : (
            <div className="bg-[#232427] border border-[#33353A] rounded overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#E5E7EB] divide-y divide-[#33353A]">
                  <thead className="bg-[#1D1D1F] text-xs font-medium text-[#9CA3AF]">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-3 py-2.5 font-medium">Severity</th>
                      <th className="px-3 py-2.5 font-medium">Root cause service</th>
                      <th className="px-3 py-2.5 font-medium">Blast radius</th>
                      <th className="px-3 py-2.5 font-medium">ETA</th>
                      <th className="px-3 py-2.5 font-medium">Detected time</th>
                      <th className="px-4 py-2.5 font-medium text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#33353A]">
                    {incidents.map((item) => {
                      const isCritical = item.severity === 'CRITICAL' || item.severity === 'HIGH';
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-[#2A2B2F] transition-colors cursor-pointer"
                          onClick={() => {
                            window.location.hash = `#/incidents/${encodeURIComponent(item.id)}`;
                          }}
                        >
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold uppercase border ${
                                item.status === 'incident'
                                  ? 'bg-[#232427] text-[#F2495C] border-[#F2495C]/50'
                                  : 'bg-[#232427] text-[#FF9830] border-[#FF9830]/50'
                              }`}
                            >
                              <ShieldAlert className="w-3 h-3" />
                              {item.status}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`font-mono text-[13px] font-semibold ${
                                isCritical ? 'text-[#F2495C]' : 'text-[#FF9830]'
                              }`}
                            >
                              {item.severity}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-[#E5E7EB]">
                            {item.rootCauseServiceName}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-[#E5E7EB]">
                            {item.blastRadiusCount}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-[#FF9830]">
                            {formatEtaSeconds(item.etaSeconds)}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-[#9CA3AF]">
                            {item.detectedTime}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <a
                              href={`#/incidents/${encodeURIComponent(item.id)}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#3C8BCE] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] rounded px-1"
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
