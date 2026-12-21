import React from 'react';
import type { EdgeType } from '../../api/registry';

interface CreateEdgeModalProps {
  pendingEdge: { source: string; target: string } | null;
  selectedEdgeType: EdgeType;
  onSelectEdgeType: (edgeType: EdgeType) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

const EDGE_TYPES: { id: EdgeType; label: string; desc: string }[] = [
  { id: 'sync', label: 'Sync RPC/HTTP', desc: 'Direct synchronous call' },
  { id: 'async', label: 'Async / Queue', desc: 'Event broker / message queue' },
  { id: 'db', label: 'Database Access', desc: 'Query or transaction' },
  { id: 'cache', label: 'Cache Lookup', desc: 'In-memory Redis/Memcached' },
];

export const CreateEdgeModal: React.FC<CreateEdgeModalProps> = ({
  pendingEdge,
  selectedEdgeType,
  onSelectEdgeType,
  onCancel,
  onConfirm,
}) => {
  if (!pendingEdge) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-[#121722] border border-[#1E2635] rounded p-5 max-w-sm w-full text-xs text-[#E6EDF7] space-y-3.5">
        <h3 className="font-semibold text-[#E6EDF7] text-sm">Create Service Dependency</h3>
        <div className="p-2.5 rounded bg-[#0B0E14] border border-[#1E2635] font-mono text-[11px]">
          <div className="text-[#8B97AB]">
            Source: <span className="text-[#E6EDF7] font-semibold">{pendingEdge.source}</span>
          </div>
          <div className="text-[#8B97AB] mt-1">
            Target: <span className="text-[#E6EDF7] font-semibold">{pendingEdge.target}</span>
          </div>
        </div>

        <div>
          <label className="block text-[#E6EDF7] font-semibold mb-1.5">
            Relationship / Call Type
          </label>
          <div className="grid grid-cols-2 gap-2">
            {EDGE_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectEdgeType(t.id)}
                className={`p-2 rounded border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                  selectedEdgeType === t.id
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#E6EDF7]'
                    : 'bg-[#0B0E14] border-[#1E2635] text-[#8B97AB] hover:text-[#E6EDF7]'
                }`}
              >
                <div className="font-semibold text-[11px] text-[#E6EDF7]">{t.label}</div>
                <div className="text-[9px] text-[#8B97AB]">{t.desc}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end space-x-2 pt-2 border-t border-[#1E2635]">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded text-[#8B97AB] hover:text-[#E6EDF7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-1.5 rounded bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0B0E14] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            Create Edge
          </button>
        </div>
      </div>
    </div>
  );
};
