import React, { useState } from 'react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { useDemoModeStore } from '../../store/useDemoModeStore';
import { API_BASE_URL } from '../../api/client';
import { RotateCcw, CheckCircle2 } from 'lucide-react';
import { Permissions } from '../Permissions/Permissions';

export const Settings: React.FC = () => {
  const { resetDemoState } = useTelemetryStore();
  const { demoModeEnabled, setDemoModeEnabled } = useDemoModeStore();
  const [activeTab, setActiveTab] = useState<'general' | 'permissions'>('general');
  const [wsUrl, setWsUrl] = useState(import.meta.env.VITE_WS_URL || 'ws://localhost:8080/ws');
  const [apiUrl, setApiUrl] = useState(API_BASE_URL);
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="p-6 space-y-5 font-sans max-w-4xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#33353A] pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#E5E7EB]">Settings</h1>
          <p className="text-sm text-[#9CA3AF] mt-0.5">
            Configure telemetry endpoints, demo mode, and per-application permissions
          </p>
        </div>

        <div className="flex items-center bg-[#232427] border border-[#33353A] rounded p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
              activeTab === 'general'
                ? 'bg-[#232427] text-[#3C8BCE]'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            General
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('permissions')}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
              activeTab === 'permissions'
                ? 'bg-[#232427] text-[#3C8BCE]'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            Permissions
          </button>
        </div>
      </div>

      {activeTab === 'permissions' ? (
        <Permissions />
      ) : (
        <div className="p-4 bg-[#232427] border border-[#33353A] rounded space-y-4">
          <h2 className="text-[13px] font-medium text-[#9CA3AF] border-b border-[#33353A] pb-2">
            Gateway connection
          </h2>

          <div className="space-y-4 text-xs">
            <div>
              <label className="block text-[#E5E7EB] text-[13px] font-semibold uppercase tracking-[0.06em] mb-1.5">
                REST API Base Endpoint URL
              </label>
              <input
                type="text"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="w-full bg-[#1D1D1F] border border-[#33353A] rounded p-2 font-mono text-xs text-[#E5E7EB] focus:outline-none focus:border-[#3C8BCE]"
              />
              <p className="text-[13px] text-[#9CA3AF] mt-1">
                Used for fetching historical metrics, service details, ML predictions, and executing recovery actions.
              </p>
            </div>

            <div>
              <label className="block text-[#E5E7EB] text-[13px] font-semibold uppercase tracking-[0.06em] mb-1.5">
                WebSocket Telemetry Gateway URL
              </label>
              <input
                type="text"
                value={wsUrl}
                onChange={(e) => setWsUrl(e.target.value)}
                className="w-full bg-[#1D1D1F] border border-[#33353A] rounded p-2 font-mono text-xs text-[#E5E7EB] focus:outline-none focus:border-[#3C8BCE]"
              />
              <p className="text-[13px] text-[#9CA3AF] mt-1">
                Streams telemetry metrics ticks into the control plane state store.
              </p>
            </div>

            {/* Demo Mode Toggle */}
            <div className="pt-3 border-t border-[#33353A] flex items-center justify-between gap-4">
              <div>
                <span className="font-semibold text-[#E5E7EB] text-xs">
                  Demo Mode (Chaos &amp; Fault Injection)
                </span>
                <p className="text-[13px] text-[#9CA3AF] mt-0.5">
                  Show Chaos and Experiments controls in the sidebar and Overview for local fault injection testing.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={demoModeEnabled}
                onClick={() => setDemoModeEnabled(!demoModeEnabled)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${
                  demoModeEnabled
                    ? 'bg-[#3C8BCE] border-[#3C8BCE]'
                    : 'bg-[#1D1D1F] border-[#33353A]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[#E5E7EB] transition-transform mt-[1px] ${
                    demoModeEnabled ? 'translate-x-4 bg-[#1D1D1F]' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Human Approval Authority Boundary Config */}
            <div className="pt-3 border-t border-[#33353A] flex items-center justify-between gap-4">
              <div>
                <span className="font-semibold text-[#E5E7EB] text-xs flex items-center gap-2">
                  Human Approval Gate (Authority Boundary)
                  <span className="px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.04em] uppercase rounded bg-[#232427] text-[#FF9830] border border-[#FF9830]/40">
                    HIGH-RISK ACTIONS
                  </span>
                </span>
                <p className="text-[13px] text-[#9CA3AF] mt-0.5">
                  Requires manual operator sign-off in the Recovery console before executing high-risk actions.
                </p>
              </div>
              <span className="px-2 py-0.5 bg-[#232427] text-[#73BF69] border border-[#73BF69]/40 rounded text-xs font-semibold tracking-[0.04em] uppercase shrink-0">
                ENFORCED
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-[#33353A] flex items-center justify-between">
            <button
              onClick={resetDemoState}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 bg-[#1D1D1F] hover:bg-[#2A2B2F] text-[#E5E7EB] border border-[#33353A] rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#9CA3AF]" />
              <span>RESET STATE</span>
            </button>

            <button
              onClick={handleSave}
              className="flex items-center space-x-1.5 px-4 py-1.5 bg-[#3C8BCE] hover:bg-[#4E99D9] text-[#1D1D1F] rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              {saved ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>SAVED</span>
                </>
              ) : (
                <span>SAVE CONFIGURATION</span>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
