import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MarkerType,
  useReactFlow,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Plus, Upload } from 'lucide-react';

import { useTelemetryStore, getMLPrediction } from '../../store/useTelemetryStore';
import { useToolbarStore } from '../../store/useToolbarStore';
import { registryApi, type TopologyServiceItem } from '../../api/registry';
import { computeAutoLayout } from '../DependencyGraph/graphLayout';
import { ImportExportModal } from '../../components/GraphBuilder/ImportExportModal';
import { ServiceWizardModal } from '../../components/ServiceWizard/ServiceWizardModal';
import { EmptyOnboardingCard } from '../../components/EmptyOnboardingCard';
import { EntityRingNode } from './EntityRingNode';
import {
  TopologyLeftPanel,
  getServiceHealthKey,
  type LeftPanelSort,
} from './TopologyLeftPanel';
import { TopologyDetailDrawer } from './TopologyDetailDrawer';
import { TopologyListTable } from './TopologyListTable';

const nodeTypes = { entityRing: EntityRingNode };

type HealthFilter = 'ALL' | 'healthy' | 'warning' | 'critical' | 'unknown';

const TopologyPageContent: React.FC = () => {
  const { services, activeFaults, tickTelemetry } = useTelemetryStore();
  const { filterEnv, filterNamespace, filterType, zoomOutTick } = useToolbarStore();
  const reactFlowInstance = useReactFlow();

  const [activeTab, setActiveTab] = useState<'graph' | 'list'>('graph');
  const [registryServices, setRegistryServices] = useState<TopologyServiceItem[]>([]);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<LeftPanelSort>('health');
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('ALL');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);

  const loadRegistry = useCallback(async () => {
    try {
      const items = await registryApi.listServices();
      if (Array.isArray(items)) setRegistryServices(items);
    } catch {
      // ignore if unavailable
    }
  }, []);

  useEffect(() => {
    loadRegistry();
  }, [loadRegistry]);

  // React to global TopToolbar zoom-out button
  useEffect(() => {
    if (zoomOutTick > 0) {
      reactFlowInstance.zoomOut({ duration: 200 });
    }
  }, [zoomOutTick, reactFlowInstance]);

  const registryMap = useMemo(() => {
    const map: Record<string, TopologyServiceItem> = {};
    registryServices.forEach((item) => {
      map[item.id] = item;
    });
    return map;
  }, [registryServices]);

  const prediction = getMLPrediction(services, activeFaults);
  const etaMap = useMemo(() => {
    const map: Record<string, number> = {};
    (prediction.affectedNodes || []).forEach((n) => {
      map[n.nodeId] = n.etaSeconds;
    });
    if (prediction.incident && prediction.rootCauseServiceId && prediction.estimatedFailureSec >= 0) {
      if (map[prediction.rootCauseServiceId] === undefined) {
        map[prediction.rootCauseServiceId] = prediction.estimatedFailureSec;
      }
    }
    return map;
  }, [prediction]);

  // Apply TopToolbar filters (env, namespace, type)
  const toolbarFilteredServices = useMemo(() => {
    return services.filter((svc) => {
      if (filterEnv !== 'ALL') {
        const env = svc.resourceAttributes?.['deployment.environment'];
        if (env !== filterEnv) return false;
      }
      if (filterNamespace !== 'ALL') {
        const ns = svc.resourceAttributes?.['service.namespace'] || registryMap[svc.id]?.namespace;
        if (ns !== filterNamespace) return false;
      }
      if (filterType !== 'ALL' && svc.type !== filterType) return false;
      return true;
    });
  }, [services, filterEnv, filterNamespace, filterType, registryMap]);

  // Summary counts
  const counts = useMemo(() => {
    const c = { healthy: 0, warning: 0, critical: 0, unknown: 0 };
    toolbarFilteredServices.forEach((svc) => {
      c[getServiceHealthKey(svc)]++;
    });
    return c;
  }, [toolbarFilteredServices]);

  // Left panel + table filtered & sorted services
  const visibleServices = useMemo(() => {
    const healthRank = { critical: 0, warning: 1, unknown: 2, healthy: 3 };
    const q = searchQuery.trim().toLowerCase();

    return toolbarFilteredServices
      .filter((svc) => {
        if (healthFilter !== 'ALL' && getServiceHealthKey(svc) !== healthFilter) return false;
        if (q && !svc.name.toLowerCase().includes(q) && !svc.id.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'eta') {
          const ea = etaMap[a.id] ?? Number.MAX_SAFE_INTEGER;
          const eb = etaMap[b.id] ?? Number.MAX_SAFE_INTEGER;
          return (ea < 0 ? Number.MAX_SAFE_INTEGER : ea) - (eb < 0 ? Number.MAX_SAFE_INTEGER : eb);
        }
        return healthRank[getServiceHealthKey(a)] - healthRank[getServiceHealthKey(b)];
      });
  }, [toolbarFilteredServices, healthFilter, searchQuery, sortBy, etaMap]);

  // Compute left-to-right flow layout
  const nodePositions = useMemo(() => {
    const topoItems: TopologyServiceItem[] = visibleServices.map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
    }));
    const edgeItems = visibleServices.flatMap((s) =>
      (s.dependencies || []).map((targetId) => ({
        sourceServiceId: s.id,
        targetServiceId: targetId,
      }))
    );
    return computeAutoLayout(topoItems, edgeItems);
  }, [visibleServices]);

  // Compute hovered upstream/downstream neighborhood
  const hoveredSet = useMemo(() => {
    if (!hoveredNodeId) return null;
    const set = new Set<string>([hoveredNodeId]);
    const hoveredSvc = visibleServices.find((s) => s.id === hoveredNodeId);
    (hoveredSvc?.dependencies || []).forEach((dep) => set.add(dep));
    visibleServices.forEach((s) => {
      if ((s.dependencies || []).includes(hoveredNodeId)) {
        set.add(s.id);
      }
    });
    return set;
  }, [hoveredNodeId, visibleServices]);

  const nodes: Node[] = useMemo(() => {
    return visibleServices.map((svc) => {
      const pos = nodePositions[svc.id] || { x: 80, y: 100 };
      const isSelected = selectedNodeId === svc.id;
      const isConnectedHighlight =
        hoveredSet !== null && hoveredSet.has(svc.id) && svc.id !== hoveredNodeId;
      const isDimmed = hoveredSet !== null && !hoveredSet.has(svc.id);

      return {
        id: svc.id,
        type: 'entityRing',
        position: pos,
        data: {
          label: svc.name,
          serviceId: svc.id,
          type: svc.type,
          status: svc.status,
          dataStatus: svc.dataStatus,
          latency: svc.latency,
          rps: svc.rps,
          isSelected,
          isConnectedHighlight,
          isDimmed,
        },
      };
    });
  }, [visibleServices, nodePositions, selectedNodeId, hoveredSet, hoveredNodeId]);

  const edges: Edge[] = useMemo(() => {
    const visibleIds = new Set(visibleServices.map((s) => s.id));
    const list: Edge[] = [];
    visibleServices.forEach((src) => {
      (src.dependencies || []).forEach((targetId) => {
        if (!visibleIds.has(targetId)) return;
        const isHighlighted =
          hoveredNodeId === src.id ||
          hoveredNodeId === targetId ||
          selectedNodeId === src.id ||
          selectedNodeId === targetId;
        const isDimmed =
          hoveredNodeId !== null && hoveredNodeId !== src.id && hoveredNodeId !== targetId;

        const strokeColor = isHighlighted ? '#3C8BCE' : '#44474E';
        const hasRpsLabel =
          src.dataStatus === 'fresh' && typeof src.rps === 'number' && src.rps > 0;

        list.push({
          id: `edge-${src.id}-${targetId}`,
          source: src.id,
          target: targetId,
          label: hasRpsLabel ? `${Math.round(src.rps)} req/s` : undefined,
          labelStyle: { fill: '#9CA3AF', fontSize: 11, fontFamily: 'noto sans' },
          labelBgStyle: { fill: '#1D1D1F', fillOpacity: 1 },
          labelBgPadding: [4, 2] as [number, number],
          style: {
            stroke: strokeColor,
            strokeWidth: isHighlighted ? 2 : 1.25,
            opacity: isDimmed ? 0.2 : 1,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: strokeColor,
            width: 14,
            height: 14,
          },
        });
      });
    });
    return list;
  }, [visibleServices, hoveredNodeId, selectedNodeId]);

  const handleSelectAndCenter = useCallback(
    (id: string) => {
      setSelectedNodeId(id);
      if (activeTab === 'graph') {
        const pos = nodePositions[id];
        if (pos) {
          reactFlowInstance.setCenter(pos.x + 42, pos.y + 42, { zoom: 1.05, duration: 250 });
        }
      }
    },
    [activeTab, nodePositions, reactFlowInstance]
  );

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedNodeId) || null,
    [services, selectedNodeId]
  );

  const selectedIncidentCount = useMemo(() => {
    if (!selectedService) return 0;
    let count = 0;
    if (
      prediction.incident &&
      (prediction.rootCauseServiceId === selectedService.id ||
        (prediction.blastRadius || []).includes(selectedService.id))
    ) {
      count += 1;
    }
    count += activeFaults.filter((f) => f.targetServiceId === selectedService.id).length;
    return count;
  }, [selectedService, prediction, activeFaults]);

  const summaryChips: {
    key: HealthFilter;
    label: string;
    count: number;
    dot: string;
  }[] = [
      { key: 'healthy', label: 'Healthy', count: counts.healthy, dot: 'bg-[#73BF69]' },
      { key: 'warning', label: 'Warning', count: counts.warning, dot: 'bg-[#FF9830]' },
      { key: 'critical', label: 'Critical', count: counts.critical, dot: 'bg-[#F2495C]' },
      { key: 'unknown', label: 'Unknown', count: counts.unknown, dot: 'bg-[#9CA3AF]' },
    ];

  return (
    <div className="h-[calc(100vh-102px)] flex flex-col font-sans bg-[#1D1D1F]">
      {/* Topology Sub-Header: Tabs + Summary Chips + Actions */}
      <div className="px-5 py-2.5 bg-[#232427] border-b border-[#33353A] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {/* Graph | List Tabs */}
          <div className="inline-flex bg-[#1D1D1F] border border-[#33353A] rounded p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('graph')}
              className={`px-3.5 py-1.5 rounded text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${activeTab === 'graph'
                  ? 'bg-[#2A2B2F] text-[#3C8BCE]'
                  : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                }`}
            >
              Graph
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className={`px-3.5 py-1.5 rounded text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${activeTab === 'list'
                  ? 'bg-[#2A2B2F] text-[#3C8BCE]'
                  : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                }`}
            >
              List
            </button>
          </div>

          {/* Clickable Summary Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {summaryChips.map((chip) => {
              const active = healthFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setHealthFilter(active ? 'ALL' : chip.key)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded border text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${active
                      ? 'bg-[#2A2B2F] border-[#3C8BCE] text-[#E5E7EB]'
                      : 'bg-[#1D1D1F] border-[#33353A] text-[#9CA3AF] hover:text-[#E5E7EB]'
                    }`}
                >
                  <span className={`w-2 h-2 rounded-full ${chip.dot}`} />
                  <span>{chip.label}</span>
                  <span className="font-mono text-[#E5E7EB]">{chip.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#1D1D1F] hover:bg-[#2A2B2F] border border-[#33353A] text-[13px] text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
          >
            <Upload className="w-4 h-4 text-[#9CA3AF]" />
            <span>Import / Export</span>
          </button>
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#3C8BCE] hover:bg-[#4E99D9] text-[#1D1D1F] text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
          >
            <Plus className="w-4 h-4" />
            <span>Add service</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      {services.length === 0 ? (
        <div className="p-4">
          <EmptyOnboardingCard
            title="No topology entities"
            description="Connect OpenTelemetry or import a topology YAML to populate the service map."
          />
        </div>
      ) : activeTab === 'list' ? (
        <div className="flex-1 overflow-y-auto p-4">
          <TopologyListTable
            services={visibleServices}
            onSelectService={(id) => {
              setSelectedNodeId(id);
            }}
          />
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden">
          {/* Left Panel (320px collapsible) */}
          <TopologyLeftPanel
            services={visibleServices}
            registryMap={registryMap}
            etaMap={etaMap}
            selectedId={selectedNodeId}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            sortBy={sortBy}
            onSortChange={setSortBy}
            collapsed={leftCollapsed}
            onToggleCollapse={() => setLeftCollapsed((c) => !c)}
            onSelectService={handleSelectAndCenter}
          />

          {/* Center React Flow Entity Graph */}
          <div className="flex-1 relative bg-[#1D1D1F]">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodeClick={(_, node) => setSelectedNodeId(node.id)}
              onNodeMouseEnter={(_, node) => setHoveredNodeId(node.id)}
              onNodeMouseLeave={() => setHoveredNodeId(null)}
              onPaneClick={() => setSelectedNodeId(null)}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              minZoom={0.2}
              maxZoom={2.5}
              className="bg-[#1D1D1F]"
            >
              <Background color="#33353A" gap={24} size={1} />
              <Controls className="!bg-[#232427] !border-[#33353A] !rounded" />
            </ReactFlow>
          </div>

          {/* Right Detail Drawer (360px on node click) */}
          <TopologyDetailDrawer
            service={selectedService}
            registryItem={selectedService ? registryMap[selectedService.id] : undefined}
            allServices={services}
            activeIncidentCount={selectedIncidentCount}
            onClose={() => setSelectedNodeId(null)}
            onSelectService={handleSelectAndCenter}
          />
        </div>
      )}

      <ImportExportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onRefreshTopology={async () => {
          await tickTelemetry();
          await loadRegistry();
        }}
      />

      <ServiceWizardModal
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onSaved={async () => {
          await tickTelemetry();
          await loadRegistry();
        }}
      />
    </div>
  );
};

export const TopologyPage: React.FC = () => (
  <ReactFlowProvider>
    <TopologyPageContent />
  </ReactFlowProvider>
);
