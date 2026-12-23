import React, { useMemo, useState, useCallback } from 'react';
import type { Node, Edge } from '@xyflow/react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { useTelemetryStore, getMLPrediction } from '../../store/useTelemetryStore';
import { registryApi, type TopologyInfo } from '../../api/registry';
import { apiFetch } from '../../api/client';
import { EntityRingNode } from '../../pages/Topology/EntityRingNode';
import { ImportExportModal } from '../GraphBuilder/ImportExportModal';
import { GitFork, Layers, ShieldAlert, Upload } from 'lucide-react';

interface TopologyGraphProps {
  height?: string;
  showMiniMap?: boolean;
  showControls?: boolean;
  showTopologySelector?: boolean;
  onNodeSelect?: (serviceId: string) => void;
  highlightedNodeIds?: string[];
  rootCauseNodeId?: string;
  className?: string;
}

export const TopologyGraph: React.FC<TopologyGraphProps> = ({
  height = '500px',
  showMiniMap = true,
  showControls = true,
  showTopologySelector = true,
  onNodeSelect,
  highlightedNodeIds,
  rootCauseNodeId,
  className = '',
}) => {
  const { services, activeFaults, setSelectedServiceId, tickTelemetry } = useTelemetryStore();
  const [topologies, setTopologies] = useState<TopologyInfo[]>([]);
  const [selectedTopo, setSelectedTopo] = useState<string>('');
  const [switchingTopo, setSwitchingTopo] = useState<boolean>(false);
  const [importModalOpen, setImportModalOpen] = useState<boolean>(false);

  const prediction = getMLPrediction(services, activeFaults);
  const hasConfirmedIncident = prediction.incident === true && prediction.state === 'incident';
  const rootCauseId = rootCauseNodeId ?? (hasConfirmedIncident ? prediction.rootCauseServiceId : '');
  const blastRadiusSet = useMemo(
    () =>
      new Set(
        highlightedNodeIds ?? (hasConfirmedIncident ? (prediction.blastRadius || []) : [])
      ),
    [highlightedNodeIds, hasConfirmedIncident, prediction.blastRadius]
  );

  React.useEffect(() => {
    registryApi.listTopologies()
      .then((items) => {
        setTopologies(items);
        const active = items.find((item) => item.active);
        if (active) setSelectedTopo(active.filename);
      })
      .catch((err) => console.error('Failed to load available topologies:', err));
  }, []);

  const handleSelectTopology = async (filename: string) => {
    setSelectedTopo(filename);
    setSwitchingTopo(true);
    try {
      await apiFetch('/topology/select', {
        method: 'POST',
        body: JSON.stringify({ filename }),
      });
      await tickTelemetry();
    } catch (err) {
      console.error('Failed to switch topology:', err);
    } finally {
      setSwitchingTopo(false);
    }
  };

  const nodeTypes = useMemo(() => ({ topologyNode: EntityRingNode }), []);

  // Compute hierarchical layout based on DAG levels
  const nodePositions = useMemo(() => {
    const positions: Record<string, { x: number; y: number }> = {};
    if (services.length === 0) return positions;

    // If no edges exist between any services, lay them out in a clean multi-row grid
    const totalEdges = services.reduce((acc, s) => acc + (s.dependencies ? s.dependencies.length : 0), 0);
    if (totalEdges === 0) {
      const COLS = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(services.length))));
      const X_SPACING = 240;
      const Y_SPACING = 150;
      services.forEach((s, idx) => {
        const row = Math.floor(idx / COLS);
        const col = idx % COLS;
        positions[s.id] = {
          x: 100 + col * X_SPACING,
          y: 40 + row * Y_SPACING,
        };
      });
      return positions;
    }

    const inDegree: Record<string, number> = {};
    services.forEach((s) => {
      inDegree[s.id] = inDegree[s.id] || 0;
      (s.dependencies || []).forEach((dep) => {
        inDegree[dep] = (inDegree[dep] || 0) + 1;
      });
    });

    const levels: Record<string, number> = {};
    const queue: { id: string; level: number }[] = [];

    services.forEach((s) => {
      if (s.type === 'gateway' || inDegree[s.id] === 0) {
        levels[s.id] = 0;
        queue.push({ id: s.id, level: 0 });
      }
    });

    if (queue.length === 0 && services.length > 0) {
      levels[services[0].id] = 0;
      queue.push({ id: services[0].id, level: 0 });
    }

    while (queue.length > 0) {
      const { id, level } = queue.shift()!;
      const svc = services.find((s) => s.id === id);
      if (svc && svc.dependencies) {
        svc.dependencies.forEach((depId) => {
          const nextLevel = level + 1;
          if (levels[depId] === undefined || levels[depId] < nextLevel) {
            levels[depId] = nextLevel;
            queue.push({ id: depId, level: nextLevel });
          }
        });
      }
    }

    const maxLevel = Math.max(0, ...Object.values(levels));
    services.forEach((s) => {
      if (levels[s.id] === undefined) {
        levels[s.id] = maxLevel + 1;
      }
    });

    const levelBuckets: Record<number, string[]> = {};
    Object.entries(levels).forEach(([id, lvl]) => {
      levelBuckets[lvl] = levelBuckets[lvl] || [];
      levelBuckets[lvl].push(id);
    });

    const Y_SPACING = 150;
    const X_SPACING = 240;

    Object.entries(levelBuckets).forEach(([lvlStr, nodeIds]) => {
      const lvl = parseInt(lvlStr, 10);
      const totalWidth = (nodeIds.length - 1) * X_SPACING;
      const startX = 400 - totalWidth / 2;

      nodeIds.forEach((id, index) => {
        positions[id] = {
          x: startX + index * X_SPACING,
          y: 40 + lvl * Y_SPACING,
        };
      });
    });

    return positions;
  }, [services]);

  // Construct ReactFlow Nodes
  const nodes: Node[] = useMemo(() => {
    return services.map((svc) => {
      const isRootCause = rootCauseId === svc.id;
      const isInBlast = blastRadiusSet.has(svc.id);
      const pos = nodePositions[svc.id] || { x: 100, y: 100 };

      return {
        id: svc.id,
        type: 'topologyNode',
        position: pos,
        data: {
          label: svc.name,
          serviceId: svc.id,
          type: svc.type,
          status: svc.status,
          dataStatus: svc.dataStatus,
          cpu: svc.cpu,
          latency: svc.latency,
          rps: svc.rps,
          replicas: svc.replicas,
          isRootCause,
          isInBlastRadius: isInBlast,
        },
      };
    });
  }, [services, nodePositions, rootCauseId, blastRadiusSet]);

  // Construct ReactFlow Edges with animated state pulses
  const edges: Edge[] = useMemo(() => {
    const edgeList: Edge[] = [];
    services.forEach((src) => {
      (src.dependencies || []).forEach((targetId) => {
        const targetSvc = services.find((s) => s.id === targetId);
        const isDegradedOrCritical =
          src.status === 'critical' ||
          src.status === 'degraded' ||
          targetSvc?.status === 'critical' ||
          targetSvc?.status === 'degraded';

        const isBlastEdge = blastRadiusSet.has(src.id) || blastRadiusSet.has(targetId);
        const isRootEdge = rootCauseId === src.id || rootCauseId === targetId;

        const strokeColor = isRootEdge || isBlastEdge
          ? '#3C8BCE'
          : isDegradedOrCritical
          ? '#FF9830'
          : '#44474E';

        edgeList.push({
          id: `edge-${src.id}-${targetId}`,
          source: src.id,
          target: targetId,
          animated: isDegradedOrCritical || isBlastEdge,
          style: {
            stroke: strokeColor,
            strokeWidth: isRootEdge || isBlastEdge ? 2 : 1.5,
            strokeDasharray: isBlastEdge ? '5,5' : undefined,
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
    return edgeList;
  }, [services, blastRadiusSet, rootCauseId]);

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      setSelectedServiceId(node.id);
      if (onNodeSelect) {
        onNodeSelect(node.id);
      }
    },
    [setSelectedServiceId, onNodeSelect]
  );

  return (
    <div className={`relative bg-[#1D1D1F] border border-[#33353A] rounded overflow-hidden flex flex-col ${className}`} style={{ height }}>
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between px-3.5 py-2.5 bg-[#232427] border-b border-[#33353A] gap-3 z-10">
        <div className="flex items-center space-x-2.5">
          <GitFork className="w-4 h-4 text-[#9CA3AF]" />
          <span className="text-[13px] font-medium text-[#E5E7EB]">
            Topology
          </span>
          <span className="text-xs text-[#9CA3AF] font-mono">
            {services.length} nodes · {edges.length} edges
          </span>
        </div>

        {/* Legend & Controls */}
        <div className="flex items-center space-x-4 text-[13px] font-sans text-[#9CA3AF]">
          <div className="hidden sm:flex items-center space-x-3">
            <span className="flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-[#73BF69]" />
              <span>Healthy</span>
            </span>
            <span className="flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-[#FF9830]" />
              <span>Warning</span>
            </span>
            <span className="flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-[#F2495C]" />
              <span>Critical</span>
            </span>
            <span className="flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-[#9CA3AF]" />
              <span>Unknown</span>
            </span>
            {rootCauseId && (
              <span className="flex items-center space-x-1.5 text-[#F2495C]">
                <span>Root: {rootCauseId}</span>
              </span>
            )}
            {blastRadiusSet.size > 0 && (
              <span className="flex items-center space-x-1.5 text-[#3C8BCE]">
                <span>Highlighted ({blastRadiusSet.size})</span>
              </span>
            )}
          </div>

          {showTopologySelector && (
            <div className="flex items-center space-x-2 pl-3 border-l border-[#33353A]">
              <div className="flex items-center space-x-1.5">
                <Layers className="w-3.5 h-3.5 text-[#9CA3AF]" />
                <select
                  value={selectedTopo}
                  onChange={(e) => handleSelectTopology(e.target.value)}
                  disabled={switchingTopo}
                  className="bg-[#1D1D1F] text-[#E5E7EB] border border-[#33353A] rounded px-2 py-1 text-xs focus:outline-none focus:border-[#3C8BCE]"
                >
                  {topologies.length === 0 && (
                    <option value="">No preset topologies</option>
                  )}
                  {topologies.map((topology) => (
                    <option key={topology.filename} value={topology.filename}>
                      {topology.name || topology.filename} ({topology.nodeCount} nodes)
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="flex items-center space-x-1 px-2.5 py-1 rounded text-xs bg-[#1D1D1F] hover:bg-[#2A2B2F] text-[#E5E7EB] border border-[#33353A] transition-colors cursor-pointer font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                title="Insert or upload YAML/JSON to define service dependencies"
              >
                <Upload className="w-3 h-3 text-[#9CA3AF]" />
                <span>Import</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Graph Canvas */}
      <div className="flex-1 w-full h-full relative">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodeClick={onNodeClick}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          attributionPosition="bottom-left"
          className="bg-[#1D1D1F]"
        >
          <Background color="#33353A" gap={20} size={1} />
          {showControls && <Controls className="!bg-[#232427] !border-[#33353A] !rounded fill-[#9CA3AF]" />}
          {showMiniMap && (
            <MiniMap
              bgColor="#1D1D1F"
              maskColor="rgba(29, 29, 31, 0.85)"
              nodeStrokeColor="#33353A"
              className="!bg-[#1D1D1F] !border !border-[#33353A] !rounded"
              nodeColor={(n) => {
                const s = (n.data as any)?.status;
                const dataStatus = (n.data as any)?.dataStatus;
                if (s === 'offline' || s === 'failed' || s === 'unknown' || s === 'stale' || dataStatus === 'stale' || dataStatus === 'unknown') return '#9CA3AF';
                if (s === 'critical') return '#F2495C';
                if (s === 'degraded') return '#FF9830';
                return '#73BF69';
              }}
            />
          )}
        </ReactFlow>

        {/* Informative notice when services exist but no directed edges have been discovered yet */}
        {services.length > 0 && edges.length === 0 && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 bg-[#232427] border border-[#33353A] border-l-2 border-l-[#FF9830] text-[#9CA3AF] text-xs px-3 py-1.5 rounded flex items-center gap-3">
            <span>0 directed edges recorded.</span>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="text-xs font-medium text-[#3C8BCE] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>Import YAML / JSON</span>
            </button>
          </div>
        )}

        {/* Floating Root Cause Badge Banner if active fault */}
        {rootCauseId && (
          <div className="absolute bottom-4 left-4 z-10 bg-[#232427] text-[#E5E7EB] px-3 py-1.5 rounded border border-[#33353A] border-l-2 border-l-[#F2495C] flex items-center space-x-2 text-xs">
            <ShieldAlert className="w-4 h-4 text-[#F2495C]" />
            <div>
              <span>Root cause: </span>
              <span className="font-mono font-medium">{rootCauseId}</span>
            </div>
          </div>
        )}
      </div>

      {/* Direct Import Modal for YAML/JSON Topology */}
      <ImportExportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onRefreshTopology={async () => {
          await tickTelemetry();
        }}
      />
    </div>
  );
};
