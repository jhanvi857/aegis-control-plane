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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#232427] p-4">
      <div className="bg-[#232427] border border-[#33353A] rounded p-5 max-w-sm w-full text-xs text-[#E5E7EB] space-y-3.5">
        <h3 className="font-semibold text-[#E5E7EB] text-sm">Create Service Dependency</h3>
        <div className="p-2.5 rounded bg-[#1D1D1F] border border-[#33353A] font-mono text-[13px]">
          <div className="text-[#9CA3AF]">
            Source: <span className="text-[#E5E7EB] font-semibold">{pendingEdge.source}</span>
          </div>
          <div className="text-[#9CA3AF] mt-1">
            Target: <span className="text-[#E5E7EB] font-semibold">{pendingEdge.target}</span>
          </div>
        </div>

        <div>
          <label className="block text-[#E5E7EB] font-semibold mb-1.5">
            Relationship / Call Type
          </label>
          <div className="grid grid-cols-2 gap-2">
            {EDGE_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectEdgeType(t.id)}
                className={`p-2 rounded border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
                  selectedEdgeType === t.id
                    ? 'bg-[#232427] border-[#3C8BCE] text-[#E5E7EB]'
                    : 'bg-[#1D1D1F] border-[#33353A] text-[#9CA3AF] hover:text-[#E5E7EB]'
                }`}
              >
                <div className="font-semibold text-[13px] text-[#E5E7EB]">{t.label}</div>
                <div className="text-[9px] text-[#9CA3AF]">{t.desc}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end space-x-2 pt-2 border-t border-[#33353A]">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded text-[#9CA3AF] hover:text-[#E5E7EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-1.5 rounded bg-[#3C8BCE] hover:bg-[#4E99D9] text-[#1D1D1F] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
          >
            Create Edge
          </button>
        </div>
      </div>
    </div>
  );
};
