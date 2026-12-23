import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Info,
  CheckCircle2,
  RefreshCw,
  X,
  Crosshair,
} from 'lucide-react';
import type { ValidationResponse, ValidationIssue } from '../../api/registry';

interface ValidationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  validation: ValidationResponse | null;
  isLoading: boolean;
  onRefresh: () => void;
  onFocusNode: (serviceId: string) => void;
  onFocusEdge?: (sourceId: string, targetId: string) => void;
}

export const ValidationDrawer: React.FC<ValidationDrawerProps> = ({
  isOpen,
  onClose,
  validation,
  isLoading,
  onRefresh,
  onFocusNode,
}) => {
  if (!isOpen) return null;

  const issues = validation?.issues || [];

  const getIssueIcon = (type: string) => {
    switch (type) {
      case 'error':
        return <AlertOctagon className="w-4 h-4 text-[#F2495C] shrink-0 mt-0.5" />;
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />;
      default:
        return <Info className="w-4 h-4 text-[#3C8BCE] shrink-0 mt-0.5" />;
    }
  };

  return (
    <aside className="w-80 sm:w-96 bg-[#232427] border-l border-[#33353A] flex flex-col h-full font-sans  z-20 shrink-0">
      {/* Header */}
      <div className="p-4 border-b border-[#33353A] flex items-center justify-between">
        <div>
          <div className="flex items-center space-x-2">
            <h3 className="text-sm font-semibold text-white">Topology Health & Validation</h3>
            {validation && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-bold uppercase ${
                  validation.valid
                    ? 'bg-[#232427] text-emerald-400 border border-emerald-500/30'
                    : 'bg-[#232427] text-[#F2495C] border border-[#F2495C]/30'
                }`}
              >
                {validation.valid ? 'Valid DAG' : 'Issues Found'}
              </span>
            )}
          </div>
          <p className="text-[13px] text-gray-400 mt-0.5">
            Detects cycles, self-loops, unmonitored dependencies & missing bindings
          </p>
        </div>
        <div className="flex items-center space-x-1">
          <button
            onClick={onRefresh}
            disabled={isLoading}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-800 rounded transition-colors"
            title="Re-validate topology"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#3C8BCE]' : ''}`} />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-800 rounded transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Summary Bar */}
      {validation && (
        <div className="grid grid-cols-4 gap-1 p-3 bg-[#1D1D1F] border-b border-[#33353A] text-center text-xs">
          <div className="p-1.5 rounded bg-[#18181B] border border-[#33353A]">
            <div className="text-xs text-gray-400">Services</div>
            <div className="font-mono font-semibold text-white">{validation.summary.serviceCount}</div>
          </div>
          <div className="p-1.5 rounded bg-[#232427] border border-[#33353A]">
            <div className="text-xs text-[#F2495C] font-medium">Errors</div>
            <div className="font-mono font-semibold text-[#F2495C]">{validation.summary.errorCount}</div>
          </div>
          <div className="p-1.5 rounded bg-[#232427] border border-amber-900/40">
            <div className="text-xs text-amber-400 font-medium">Warnings</div>
            <div className="font-mono font-semibold text-amber-300">{validation.summary.warningCount}</div>
          </div>
          <div className="p-1.5 rounded bg-[#232427] border border-[#33353A]">
            <div className="text-xs text-[#3C8BCE] font-medium">SCC Cycles</div>
            <div className="font-mono font-semibold text-[#3C8BCE]">{validation.summary.sccCycles}</div>
          </div>
        </div>
      )}

      {/* Issues List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {issues.length === 0 ? (
          <div className="py-12 text-center text-gray-400">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-80" />
            <div className="text-xs font-semibold text-gray-300">Clean Topology Graph</div>
            <p className="text-[13px] text-gray-400 max-w-xs mx-auto mt-1">
              No orphan nodes, duplicate IDs, self-loops, or cycles detected. Ready for autonomous recovery planning.
            </p>
          </div>
        ) : (
          issues.map((issue: ValidationIssue, idx: number) => {
            const hasFocus = Boolean(issue.serviceId || issue.sourceId);
            return (
              <div
                key={idx}
                className={`p-3 rounded border text-xs transition-all ${
                  issue.type === 'error'
                    ? 'bg-[#232427] border-[#F2495C] text-[#F2495C]'
                    : issue.type === 'warning'
                    ? 'bg-[#232427] border-amber-900/50 text-amber-200'
                    : 'bg-[#232427] /50 '
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start space-x-2 min-w-0">
                    {getIssueIcon(issue.type)}
                    <div className="min-w-0">
                      <div className="font-mono text-xs uppercase font-bold tracking-wider opacity-80">
                        {issue.code}
                      </div>
                      <div className="text-[12px] font-medium text-gray-200 mt-0.5 leading-snug">
                        {issue.message}
                      </div>
                    </div>
                  </div>

                  {hasFocus && (
                    <button
                      onClick={() => {
                        if (issue.serviceId) onFocusNode(issue.serviceId);
                        else if (issue.sourceId) onFocusNode(issue.sourceId);
                      }}
                      className="shrink-0 p-1 rounded bg-[#33353A] hover:bg-[#3C8BCE] text-gray-300 hover:text-white transition-colors flex items-center space-x-1"
                      title="Center and focus on canvas"
                    >
                      <Crosshair className="w-3 h-3" />
                      <span className="text-xs">Focus</span>
                    </button>
                  )}
                </div>

                {issue.details && issue.details.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-gray-800/60 font-mono text-xs text-gray-400 space-y-0.5">
                    {issue.details.map((d, dIdx) => (
                      <div key={dIdx} className="truncate">• {d}</div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
