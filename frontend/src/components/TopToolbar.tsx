import React, { useMemo, useState } from 'react';
import { RefreshCw, ZoomOut, Play, Pause, Clock, ChevronRight } from 'lucide-react';
import type { AppRoute } from '../hooks/useHashRoute';
import { useTelemetryStore } from '../store/useTelemetryStore';
import { useToolbarStore, type TimeRangeOption } from '../store/useToolbarStore';

interface TopToolbarProps {
  currentRoute: AppRoute;
  incidentId?: string;
}

const ROUTE_LABELS: Record<AppRoute, string> = {
  overview: 'Overview',
  topology: 'Topology',
  incidents: 'Incidents',
  'incident-detail': 'Incidents',
  recovery: 'Recovery',
  services: 'Services',
  connections: 'Connections',
  settings: 'Settings',
  chaos: 'Chaos',
  experiments: 'Experiments',
};

const TIME_RANGES: { value: TimeRangeOption; label: string }[] = [
  { value: '5m', label: 'Last 5m' },
  { value: '15m', label: 'Last 15m' },
  { value: '1h', label: 'Last 1h' },
  { value: '6h', label: 'Last 6h' },
];

export const TopToolbar: React.FC<TopToolbarProps> = ({ currentRoute, incidentId }) => {
  const { services, tickTelemetry, lastBackendSync, historySnapshots } = useTelemetryStore();
  const {
    isPaused,
    togglePaused,
    timeRange,
    setTimeRange,
    filterEnv,
    setFilterEnv,
    filterNamespace,
    setFilterNamespace,
    filterType,
    setFilterType,
    triggerZoomOut,
  } = useToolbarStore();

  const [refreshing, setRefreshing] = useState(false);

  const envOptions = useMemo(() => {
    const vals = new Set<string>();
    services.forEach((s) => {
      const env = s.resourceAttributes?.['deployment.environment'];
      if (env && env.trim()) vals.add(env.trim());
    });
    return Array.from(vals).sort();
  }, [services]);

  const nsOptions = useMemo(() => {
    const vals = new Set<string>();
    services.forEach((s) => {
      const ns = s.resourceAttributes?.['service.namespace'];
      if (ns && ns.trim()) vals.add(ns.trim());
    });
    return Array.from(vals).sort();
  }, [services]);

  const typeOptions = useMemo(() => {
    const vals = new Set<string>();
    services.forEach((s) => {
      if (s.type && s.type.trim()) vals.add(s.type.trim());
    });
    return Array.from(vals).sort();
  }, [services]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await tickTelemetry();
    } finally {
      setTimeout(() => setRefreshing(false), 300);
    }
  };

  const formattedSync = lastBackendSync
    ? (() => {
        const d = new Date(lastBackendSync);
        return Number.isNaN(d.getTime()) ? lastBackendSync : d.toLocaleTimeString();
      })()
    : '—';

  return (
    <div className="bg-[#232427] border-b border-[#33353A] px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[13px] font-sans">
      {/* Left: Breadcrumbs + Data-Backed Filter Chips */}
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px]">
          <a
            href="#/overview"
            className="text-[#9CA3AF] hover:text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] rounded"
          >
            Observability
          </a>
          <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF]" />
          <span className="text-[#E5E7EB] font-medium">{ROUTE_LABELS[currentRoute]}</span>
          {currentRoute === 'incident-detail' && incidentId && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF]" />
              <span className="font-mono text-[#9CA3AF] truncate max-w-[140px]">
                {incidentId}
              </span>
            </>
          )}
        </nav>

        {(envOptions.length > 0 || nsOptions.length > 0 || typeOptions.length > 0) && (
          <div className="h-3.5 w-px bg-[#33353A] hidden sm:block" />
        )}

        {/* Filter chips (only rendered when registry/store data has those fields) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {envOptions.length > 0 && (
            <label className="inline-flex items-center gap-1 bg-[#1D1D1F] border border-[#33353A] rounded px-2 py-0.5 text-[13px] text-[#9CA3AF]">
              <span>env:</span>
              <select
                value={filterEnv}
                onChange={(e) => setFilterEnv(e.target.value)}
                className="bg-transparent text-[#E5E7EB] focus:outline-none cursor-pointer"
              >
                <option value="ALL" className="bg-[#232427]">all</option>
                {envOptions.map((env) => (
                  <option key={env} value={env} className="bg-[#232427]">{env}</option>
                ))}
              </select>
            </label>
          )}

          {nsOptions.length > 0 && (
            <label className="inline-flex items-center gap-1 bg-[#1D1D1F] border border-[#33353A] rounded px-2 py-0.5 text-[13px] text-[#9CA3AF]">
              <span>ns:</span>
              <select
                value={filterNamespace}
                onChange={(e) => setFilterNamespace(e.target.value)}
                className="bg-transparent text-[#E5E7EB] focus:outline-none cursor-pointer"
              >
                <option value="ALL" className="bg-[#232427]">all</option>
                {nsOptions.map((ns) => (
                  <option key={ns} value={ns} className="bg-[#232427]">{ns}</option>
                ))}
              </select>
            </label>
          )}

          {typeOptions.length > 0 && (
            <label className="inline-flex items-center gap-1 bg-[#1D1D1F] border border-[#33353A] rounded px-2 py-0.5 text-[13px] text-[#9CA3AF]">
              <span>type:</span>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="bg-transparent text-[#E5E7EB] focus:outline-none cursor-pointer"
              >
                <option value="ALL" className="bg-[#232427]">all</option>
                {typeOptions.map((t) => (
                  <option key={t} value={t} className="bg-[#232427]">{t}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {/* Right: Time range, Zoom out, Refresh, Live/Paused, Last updated */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex items-center gap-1.5 bg-[#1D1D1F] border border-[#33353A] rounded px-2.5 py-1.5 text-[13px] text-[#9CA3AF]"
          title={`Buffered history snapshots: ${historySnapshots.length}`}
        >
          <Clock className="w-3.5 h-3.5" />
          <select
            aria-label="Time range"
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value as TimeRangeOption)}
            className="bg-transparent text-[#E5E7EB] focus:outline-none cursor-pointer"
          >
            {TIME_RANGES.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#232427]">
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={triggerZoomOut}
          title="Zoom out graph"
          className="inline-flex items-center gap-1.5 bg-[#1D1D1F] hover:bg-[#2A2B2F] border border-[#33353A] rounded px-2.5 py-1.5 text-[13px] text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
        >
          <ZoomOut className="w-3.5 h-3.5 text-[#9CA3AF]" />
          <span className="hidden md:inline">Zoom out</span>
        </button>

        <button
          type="button"
          onClick={handleManualRefresh}
          title="Refresh telemetry now"
          className="inline-flex items-center gap-1.5 bg-[#1D1D1F] hover:bg-[#2A2B2F] border border-[#33353A] rounded px-2.5 py-1.5 text-[13px] text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#9CA3AF] ${refreshing ? 'animate-spin text-[#3C8BCE]' : ''}`} />
          <span className="hidden md:inline">Refresh</span>
        </button>

        <button
          type="button"
          onClick={togglePaused}
          title={isPaused ? 'Resume live polling' : 'Pause live polling'}
          className="inline-flex items-center gap-1.5 bg-[#1D1D1F] hover:bg-[#2A2B2F] border border-[#33353A] rounded px-3 py-1.5 text-[13px] text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
        >
          <span
            className={`w-2 h-2 rounded-full ${isPaused ? 'bg-[#FF9830]' : 'bg-[#73BF69]'}`}
          />
          {isPaused ? (
            <>
              <Play className="w-3 h-3 text-[#FF9830]" />
              <span className="text-[#FF9830] font-medium">Paused</span>
            </>
          ) : (
            <>
              <Pause className="w-3 h-3 text-[#9CA3AF]" />
              <span>Live</span>
            </>
          )}
        </button>

        <span className="text-[13px] text-[#9CA3AF] font-mono hidden lg:inline" title="Last telemetry update">
          Updated {formattedSync}
        </span>
      </div>
    </div>
  );
};
