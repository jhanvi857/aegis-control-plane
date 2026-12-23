import React, { useState } from 'react';
import type { LogEntry } from '../types/telemetry';
import { Terminal, Search, Copy } from 'lucide-react';

interface LogStreamerProps {
  logs: LogEntry[];
  serviceFilter?: string;
  maxHeight?: string;
}

export const LogStreamer: React.FC<LogStreamerProps> = ({
  logs,
  serviceFilter,
  maxHeight = 'max-h-72',
}) => {
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'INFO' | 'WARN' | 'ERROR'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const filteredLogs = logs.filter((log) => {
    if (serviceFilter && log.serviceId !== serviceFilter) return false;
    if (levelFilter !== 'ALL' && log.level !== levelFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        (log.message || '').toLowerCase().includes(q) ||
        (log.serviceName || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Display newest logs first so live events are immediately visible
  const displayedLogs = [...filteredLogs].reverse();

  const handleCopy = () => {
    const text = displayedLogs.map((l) => `[${l.timestamp}] [${l.level}] [${l.serviceName}] ${l.message}`).join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-[#1D1D1F] border border-[#33353A] rounded-[10px] text-xs overflow-hidden ">
      {/* Header controls */}
      <div className="bg-[#232427] px-4 py-2.5 border-b border-[#33353A] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <Terminal className="w-3.5 h-3.5 text-[#3C8BCE]" />
          <span className="font-sans text-[13px] font-semibold text-white uppercase tracking-[0.07em] leading-[16px]">
            TELEMETRY LOG STREAM
          </span>
          <span className="text-xs font-sans font-semibold tracking-[0.04em] bg-[#232427] text-[#3C8BCE] border border-[#3C8BCE] px-1.5 py-0.5 rounded">
            {filteredLogs.length} EVENTS
          </span>
        </div>

        <div className="flex items-center space-x-2 font-sans">
          {/* Level Filter Buttons */}
          <div className="flex bg-[#1D1D1F] border border-[#33353A] rounded p-0.5 space-x-0.5">
            {(['ALL', 'INFO', 'WARN', 'ERROR'] as const).map((lvl) => (
              <button
                key={lvl}
                onClick={() => setLevelFilter(lvl)}
                className={`px-2 py-0.5 rounded text-xs font-semibold tracking-[0.04em] uppercase ${
                  levelFilter === lvl
                    ? lvl === 'ERROR'
                      ? 'bg-[#232427] text-[#F2495C] border border-[#F2495C]/60'
                      : lvl === 'WARN'
                      ? 'bg-[#232427] text-[#FF9830] border border-[#FF9830]/60'
                      : lvl === 'INFO'
                      ? 'bg-[#232427] text-[#73BF69] border border-[#73BF69]/60'
                      : 'bg-[#2A2B2F] text-white border border-[#33353A]'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-500 absolute left-2.5 top-1.5" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-[#1D1D1F] border border-[#33353A] rounded pl-7 pr-2 py-1 text-[13px] font-sans text-gray-200 focus:outline-none focus:border-[#3C8BCE] w-28 sm:w-36"
            />
          </div>

          {/* Copy Button */}
          <button
            onClick={handleCopy}
            className={`px-2 py-1 font-semibold flex items-center space-x-1 border rounded text-xs tracking-[0.04em] transition-all ${
              copied
                ? 'bg-[#232427] text-[#73BF69] border-[#73BF69]'
                : 'bg-[#1D1D1F] hover:bg-[#2A2B2F] text-gray-300 border-[#33353A]'
            }`}
            title="Copy logs to clipboard"
          >
            <Copy className="w-3 h-3" />
            <span>{copied ? 'COPIED' : 'COPY'}</span>
          </button>
        </div>
      </div>

      {/* Log Feed Console */}
      <div className={`p-3 overflow-y-auto ${maxHeight} space-y-1 leading-normal`}>
        {displayedLogs.length === 0 ? (
          <div className="text-gray-500 text-center py-6 font-sans text-xs">
            No telemetry log entries matching current filter criteria.
          </div>
        ) : (
          displayedLogs.map((log) => {
            const levelStyle =
              log.level === 'ERROR'
                ? 'text-[#F2495C]'
                : log.level === 'WARN'
                ? 'text-[#FF9830]'
                : 'text-[#73BF69]';

            return (
              <div
                key={log.id}
                className="flex items-baseline space-x-2 text-[13px] hover:bg-[#232427] px-1.5 py-0.5 rounded transition-colors"
              >
                <span className="font-mono text-xs font-normal text-gray-500 shrink-0">{log.timestamp}</span>
                <span className={`font-sans text-xs font-semibold tracking-[0.04em] uppercase shrink-0 w-12 ${levelStyle}`}>
                  [{log.level}]
                </span>
                <span className="font-mono text-[13px] font-semibold text-[#3C8BCE] shrink-0">
                  {log.serviceName}
                </span>
                <span className="font-sans text-[13px] font-medium text-gray-200 break-all">{log.message}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
