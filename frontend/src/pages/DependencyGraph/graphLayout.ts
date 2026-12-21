import type { TopologyEdgeItem, TopologyServiceItem } from '../../api/registry';

/**
 * Hierarchical / Topological Auto-Layout Algorithm using BFS levels.
 */
export function computeAutoLayout(
  services: TopologyServiceItem[],
  edges: TopologyEdgeItem[]
): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  if (services.length === 0) return positions;

  const inDegree: Record<string, number> = {};
  const adj: Record<string, string[]> = {};

  services.forEach((s) => {
    inDegree[s.id] = 0;
    adj[s.id] = [];
  });

  edges.forEach((e) => {
    if (inDegree[e.targetServiceId] !== undefined) {
      inDegree[e.targetServiceId]++;
    }
    if (adj[e.sourceServiceId]) {
      adj[e.sourceServiceId].push(e.targetServiceId);
    }
  });

  // Assign levels using BFS
  const levels: Record<string, number> = {};
  const queue: { id: string; level: number }[] = [];

  services.forEach((s) => {
    if (inDegree[s.id] === 0 || s.type === 'gateway') {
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
    (adj[id] || []).forEach((nextId) => {
      const nextLevel = level + 1;
      if (levels[nextId] === undefined || levels[nextId] < nextLevel) {
        levels[nextId] = nextLevel;
        queue.push({ id: nextId, level: nextLevel });
      }
    });
  }

  // Handle remaining unvisited nodes
  const maxLevel = Math.max(0, ...Object.values(levels));
  services.forEach((s) => {
    if (levels[s.id] === undefined) {
      levels[s.id] = maxLevel + 1;
    }
  });

  // Group by level
  const levelGroups: Record<number, string[]> = {};
  Object.entries(levels).forEach(([id, lvl]) => {
    levelGroups[lvl] = levelGroups[lvl] || [];
    levelGroups[lvl].push(id);
  });

  const X_SPACING = 320;
  const Y_SPACING = 150;

  Object.entries(levelGroups).forEach(([lvlStr, group]) => {
    const lvl = Number(lvlStr);
    const totalHeight = group.length * Y_SPACING;
    const startY = 80 - totalHeight / 2;

    group.forEach((id, idx) => {
      positions[id] = {
        x: 80 + lvl * X_SPACING,
        y: Math.max(50, startY + idx * Y_SPACING + 100),
      };
    });
  });

  return positions;
}
