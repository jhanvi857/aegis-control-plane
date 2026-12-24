import React, { useEffect, useState } from 'react';
import { useTelemetryStore, getMLPrediction } from '../../store/useTelemetryStore';
import { useDemoModeStore } from '../../store/useDemoModeStore';
import { recoveryApi } from '../../api/recovery';
import { StatusCard } from '../../components/StatusCard';
import { EmptyOnboardingCard } from '../../components/EmptyOnboardingCard';
import { TopologyGraph } from '../../components/TopologyGraph';
import { MetricChart } from '../../components/MetricChart';
import { LogStreamer } from '../../components/LogStreamer';
import { ChaosControls } from '../../components/ChaosControls';
import { ServiceDetailModal } from '../Services/ServiceDetailModal';
import {
  Activity,
  BrainCircuit,
  RotateCcw,
  Zap,
  ChevronRight,
} from 'lucide-react';

interface DashboardProps {
  onNavigate: (path: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { demoModeEnabled } = useDemoModeStore();
  const {
    services,
    activeFaults,
    logs,
    recoveryHistory,
    systemMode,
    injectChaosFault,
    clearAllChaosFaults,
  } = useTelemetryStore();

  const [demoBannerMessage, setDemoBannerMessage] = useState<string | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(0);

  useEffect(() => {
    let mounted = true;
    recoveryApi
      .getPending()
      .then((items) => {
        if (mounted && Array.isArray(items)) {
          setPendingApprovalsCount(items.length);
        }
      })
      .catch(() => {
        // ignore if unauthenticated or offline
      });
    return () => {
      mounted = false;
    };
  }, [services.length]);

  const prediction = getMLPrediction(services, activeFaults);
  const isIncident = prediction.incident === true && prediction.state === 'incident';

  const hasFreshData = services.some((s) => s.dataStatus === 'fresh');
  const freshServiceCount = services.filter((s) => s.dataStatus === 'fresh').length;
  const runningServicesCount = services.filter(
    (s) => s.dataStatus === 'fresh' && (s.status === 'healthy' || s.status === 'degraded')
  ).length;

  // Aggregate global metric trends from services history for sparklines
  const maxHistoryService = services.reduce(
    (max, s) => ((s.history?.length || 0) > (max?.history?.length || 0) ? s : max),
    services[0]
  );
  const historyLen = maxHistoryService?.history?.length || 0;
  const globalHistory = Array.from({ length: historyLen }).map((_, idx) => {
    const timestamp = maxHistoryService?.history[idx]?.timestamp || '';
    const averageObserved = (signal: string, key: 'cpu' | 'latency' | 'memory') => {
      const values = services.flatMap((s) => {
        const point = s.history?.[idx];
        if (!point || typeof point[key] !== 'number') return [];
        const signalAllowed =
          !s.observedSignals || s.observedSignals.length === 0 || s.observedSignals.includes(signal);
        const isUsable = s.dataStatus !== 'stale' && signalAllowed;
        return isUsable ? [point[key]] : [];
      });
      return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : undefined;
    };
    const observedRps = services.flatMap((s) => {
      const point = s.history?.[idx];
      if (!point || typeof point.rps !== 'number') return [];
      const signalAllowed =
        !s.observedSignals || s.observedSignals.length === 0 || s.observedSignals.includes('rps');
      const isUsable = s.dataStatus !== 'stale' && signalAllowed;
      return isUsable ? [point.rps] : [];
    });

    return {
      timestamp,
      cpu: averageObserved('cpu', 'cpu'),
      latency: averageObserved('latency', 'latency'),
      memory: averageObserved('memory', 'memory'),
      rps: observedRps.length ? Math.round(observedRps.reduce((a, b) => a + b, 0)) : undefined,
    };
  });

  const cpuSpark = globalHistory.map((p) => p.cpu).filter((v): v is number => typeof v === 'number');
  const latSpark = globalHistory.map((p) => p.latency).filter((v): v is number => typeof v === 'number');
  const memSpark = globalHistory.map((p) => p.memory).filter((v): v is number => typeof v === 'number');
  const rpsSpark = globalHistory.map((p) => p.rps).filter((v): v is number => typeof v === 'number');

  const hasCpuData = cpuSpark.length > 0;
  const hasLatData = latSpark.length > 0;
  const hasMemData = memSpark.length > 0;
  const hasRpsData = rpsSpark.length > 0;
  const hasAnyChartData = hasCpuData || hasLatData || hasMemData || hasRpsData;

  const currentModeLabel = systemMode?.simulationMode
    ? 'Simulate'
    : systemMode?.demoMode
      ? 'Demo'
      : systemMode?.modeLabel || (services.length > 0 ? 'Observe' : '—');

  const triggerDemoScenario = async (scenario: 'cpu' | 'latency' | 'leak' | 'reset') => {
    if (scenario === 'reset') {
      await clearAllChaosFaults();
      setDemoBannerMessage('All active faults cleared.');
      setTimeout(() => setDemoBannerMessage(null), 4000);
      return;
    }

    const ids = services.map((s) => s.id);
    const targetA = ids[0] || 'service-0';
    const targetB = ids.length > 1 ? ids[1] : targetA;
    const targetC = ids.length > 2 ? ids[2] : targetB;
    const targetD = ids.length > 3 ? ids[3] : targetC;

    if (scenario === 'cpu') {
      await injectChaosFault('cpu_stress', targetC, 35);
      setDemoBannerMessage(`Injected CPU stress on ${targetC}.`);
    } else if (scenario === 'latency') {
      await injectChaosFault('latency', targetB, 35);
      setDemoBannerMessage(`Injected latency on ${targetB}.`);
    } else if (scenario === 'leak') {
      await injectChaosFault('memory_leak', targetD, 40);
      setDemoBannerMessage(`Injected memory leak on ${targetD}.`);
    }
    setTimeout(() => setDemoBannerMessage(null), 5000);
  };

  return (
    <div className="p-6 space-y-5 font-sans">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#33353A] pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#E5E7EB]">Overview</h1>
          <p className="text-sm text-[#9CA3AF] mt-0.5">
            Service health, dependency topology, and recent recovery activity
          </p>
        </div>

        {/* Demo Presets (Demo mode only) */}
        {demoModeEnabled && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => triggerDemoScenario('cpu')}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[#232427] hover:bg-[#2A2B2F] text-[#E5E7EB] rounded text-sm border border-[#33353A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              <Zap className="w-3.5 h-3.5 text-[#FF9830]" />
              <span>CPU Cascade</span>
            </button>
            <button
              type="button"
              onClick={() => triggerDemoScenario('latency')}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[#232427] hover:bg-[#2A2B2F] text-[#E5E7EB] rounded text-sm border border-[#33353A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              <Activity className="w-3.5 h-3.5 text-[#3C8BCE]" />
              <span>Latency Gate</span>
            </button>
            <button
              type="button"
              onClick={() => triggerDemoScenario('leak')}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[#232427] hover:bg-[#2A2B2F] text-[#E5E7EB] rounded text-sm border border-[#33353A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              <BrainCircuit className="w-3.5 h-3.5 text-[#3C8BCE]" />
              <span>Memory SCC</span>
            </button>
            <button
              type="button"
              onClick={() => triggerDemoScenario('reset')}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[#232427] hover:bg-[#2A2B2F] text-[#9CA3AF] hover:text-[#E5E7EB] rounded text-sm border border-[#33353A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>

      {/* Slim Single-Line Demo Notice */}
      {demoModeEnabled && demoBannerMessage && (
        <div className="bg-[#232427] border border-[#33353A] border-l-2 border-l-[#3C8BCE] rounded px-3 py-2 text-sm text-[#E5E7EB] font-mono">
          {demoBannerMessage}
        </div>
      )}

      {/* Slim Single-Line Telemetry Warning */}
      {services.length > 0 && !hasFreshData && (
        <div
          className="bg-[#232427] border border-[#33353A] border-l-2 border-l-[#FF9830] rounded px-3 py-1.5 text-sm text-[#9CA3AF] flex items-center justify-between gap-2"
          role="status"
        >
          <span>
            No fresh telemetry for {services.length} registered service(s). Metrics show last known or empty state.
          </span>
          <a href="#/connections" className="text-[#3C8BCE] hover:underline shrink-0">
            Connections
          </a>
        </div>
      )}
      {services.length > 0 && hasFreshData && freshServiceCount < services.length && (
        <div
          className="bg-[#232427] border border-[#33353A] border-l-2 border-l-[#FF9830] rounded px-3 py-1.5 text-sm text-[#9CA3AF]"
          role="status"
        >
          Partial telemetry: {freshServiceCount} of {services.length} registered services have fresh data.
        </div>
      )}

      {/* Onboarding Card (only when 0 services) OR Real-State Stat Row */}
      {services.length === 0 ? (
        <EmptyOnboardingCard
          title="Waiting for telemetry"
          description="No services are registered yet. Connect OpenTelemetry or Prometheus to begin monitoring."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatusCard
            title="Healthy services"
            hasData={true}
            status={
              !hasFreshData
                ? 'unknown'
                : runningServicesCount === services.length
                  ? 'healthy'
                  : 'warning'
            }
            value={`${runningServicesCount}/${services.length}`}
            subText={hasFreshData ? `${freshServiceCount} fresh` : 'Awaiting fresh telemetry'}
            tooltip="Services reporting fresh healthy or degraded state out of total registered"
            sparkline={cpuSpark}
          />

          <StatusCard
            title="Open incidents"
            hasData={true}
            status={isIncident ? 'critical' : 'healthy'}
            value={isIncident ? 1 : 0}
            subText={isIncident ? prediction.rootCauseServiceName : 'None active'}
            tooltip="Sustained incidents passing freshness and window gates"
            sparkline={latSpark}
          />

          <StatusCard
            title="Pending approvals"
            hasData={true}
            status={pendingApprovalsCount > 0 ? 'warning' : 'healthy'}
            value={pendingApprovalsCount}
            subText={pendingApprovalsCount > 0 ? 'Awaiting operator' : 'Gate clear'}
            tooltip="Medium/high-risk recovery plans awaiting operator approval"
          />

          <StatusCard
            title="Current mode"
            hasData={true}
            status={systemMode?.simulationMode || systemMode?.demoMode ? 'warning' : 'healthy'}
            value={currentModeLabel}
            subText={systemMode?.clusterId || 'Control plane'}
            tooltip="Active execution mode from /system/mode"
          />
        </div>
      )}

      {/* Monitoring Time-Series Graphs (hidden when empty) */}
      {hasAnyChartData && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {hasCpuData && (
            <MetricChart
              title="CPU utilization"
              data={globalHistory}
              dataKey="cpu"
              lineColor="#F2495C"
              unit="%"
            />
          )}
          {hasLatData && (
            <MetricChart
              title="Latency (p95)"
              data={globalHistory}
              dataKey="latency"
              lineColor="#FF9830"
              unit="ms"
            />
          )}
          {hasMemData && (
            <MetricChart
              title="Memory footprint"
              data={globalHistory}
              dataKey="memory"
              lineColor="#3C8BCE"
              unit="%"
            />
          )}
          {hasRpsData && (
            <MetricChart
              title="Throughput (RPS)"
              data={globalHistory}
              dataKey="rps"
              lineColor="#73BF69"
              unit="req/s"
            />
          )}
        </div>
      )}

      {/* Topology (Wide, Tall) */}
      <TopologyGraph
        height="520px"
        showMiniMap={true}
        showControls={true}
        showTopologySelector={true}
        onNodeSelect={(nodeId) => setSelectedServiceId(nodeId)}
      />

      {/* Telemetry Log Stream */}
      <LogStreamer logs={logs} maxHeight="max-h-56" />

      {/* Recent Incidents & Actions Table */}
      <div className="bg-[#232427] border border-[#33353A] rounded overflow-hidden">
        <div className="px-4 py-3 border-b border-[#33353A] flex items-center justify-between">
          <h2 className="text-[16px] font-medium text-[#E5E7EB]">
            Recent incidents &amp; recovery actions
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('/incidents')}
            className="inline-flex items-center gap-1 text-sm font-medium text-[#3C8BCE] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] rounded px-1"
          >
            <span>View incidents</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-[#E5E7EB] divide-y divide-[#33353A]">
            <thead className="bg-[#121114] text-sm font-medium text-[#9CA3AF]">
              <tr>
                <th className="px-4 py-3 font-medium">Time</th>
                <th className="px-3 py-3 font-medium">Type</th>
                <th className="px-3 py-3 font-medium">Service</th>
                <th className="px-3 py-3 font-medium">Detail</th>
                <th className="px-4 py-3 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#33353A]">
              {isIncident && (
                <tr
                  className="hover:bg-[#2A2B2F] transition-colors cursor-pointer"
                  onClick={() => onNavigate('/incidents/current')}
                >
                  <td className="px-4 py-2.5 font-mono text-[#9CA3AF]">Live</td>
                  <td className="px-3 py-2.5">Incident</td>
                  <td className="px-3 py-2.5 font-mono">{prediction.rootCauseServiceName || '—'}</td>
                  <td className="px-3 py-2.5 text-[#9CA3AF] truncate max-w-md">
                    {prediction.rootCauseReason}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <span className="inline-flex items-center gap-1.5 text-[#F2495C]">
                      <span className="w-2 h-2 rounded-full bg-[#F2495C]" />
                      Active
                    </span>
                  </td>
                </tr>
              )}
              {recoveryHistory.slice(0, 8).map((item) => (
                <tr key={item.id} className="hover:bg-[#2A2B2F] transition-colors">
                  <td className="px-4 py-2.5 font-mono text-[#9CA3AF]">{item.timestamp}</td>
                  <td className="px-3 py-2.5">Recovery</td>
                  <td className="px-3 py-2.5 font-mono">{item.targetService}</td>
                  <td className="px-3 py-2.5 text-[#9CA3AF]">{item.actionTitle}</td>
                  <td className="px-4 py-2.5 text-right font-mono">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${item.status === 'Verified' || item.status === 'Completed'
                          ? 'bg-[#73BF69]'
                          : item.status === 'Verifying'
                            ? 'bg-[#FF9830]'
                            : 'bg-[#F2495C]'
                          }`}
                      />
                      {item.status}
                    </span>
                  </td>
                </tr>
              ))}
              {!isIncident && recoveryHistory.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-[#9CA3AF]">
                    No recent incidents or recovery actions recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Demo Mode Chaos Controls (hidden unless Demo mode ON) */}
      {demoModeEnabled && <ChaosControls />}

      {selectedServiceId && (
        <ServiceDetailModal
          serviceId={selectedServiceId}
          onClose={() => setSelectedServiceId(null)}
        />
      )}
    </div>
  );
};
