import React, { useState } from 'react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { useDemoModeStore } from '../../store/useDemoModeStore';
import { API_BASE_URL } from '../../api/client';
import { Settings as SettingsIcon, RotateCcw, CheckCircle2 } from 'lucide-react';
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
    <div className="p-6 space-y-6 font-sans max-w-4xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2635] pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <SettingsIcon className="w-5 h-5 text-[#38BDF8]" />
            <h1 className="text-[22px] font-semibold text-[#E6EDF7] tracking-[-0.02em]">
              Settings & Access Control
            </h1>
          </div>
          <p className="text-xs text-[#8B97AB] mt-0.5">
            Configure telemetry endpoints, operator preferences, and per-application permissions
          </p>
        </div>

        <div className="flex items-center bg-[#121722] border border-[#1E2635] rounded p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              activeTab === 'general'
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/50'
                : 'text-[#8B97AB] hover:text-[#E6EDF7]'
            }`}
          >
            General
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('permissions')}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              activeTab === 'permissions'
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/50'
                : 'text-[#8B97AB] hover:text-[#E6EDF7]'
            }`}
          >
            Permissions
          </button>
        </div>
      </div>

      {activeTab === 'permissions' ? (
        <Permissions />
      ) : (
        <div className="p-4 bg-[#121722] border border-[#1E2635] rounded space-y-4">
          <h3 className="text-[11px] font-semibold text-[#8B97AB] uppercase tracking-[0.07em] border-b border-[#1E2635] pb-2">
            BACKEND GATEWAY CONNECTION SETUP
          </h3>

          <div className="space-y-4 text-xs">
            <div>
              <label className="block text-[#E6EDF7] text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5">
                REST API Base Endpoint URL
              </label>
              <input
                type="text"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                className="w-full bg-[#0B0E14] border border-[#1E2635] rounded p-2 font-mono text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
              />
              <p className="text-[11px] text-[#8B97AB] mt-1">
                Used for fetching historical metrics, service details, ML predictions, and executing recovery actions.
              </p>
            </div>

            <div>
              <label className="block text-[#E6EDF7] text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5">
                WebSocket Telemetry Gateway URL
              </label>
              <input
                type="text"
                value={wsUrl}
                onChange={(e) => setWsUrl(e.target.value)}
                className="w-full bg-[#0B0E14] border border-[#1E2635] rounded p-2 font-mono text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
              />
              <p className="text-[11px] text-[#8B97AB] mt-1">
                Streams telemetry metrics ticks into the control plane state store.
              </p>
            </div>

            {/* Demo Mode Toggle */}
            <div className="pt-3 border-t border-[#1E2635] flex items-center justify-between gap-4">
              <div>
                <span className="font-semibold text-[#E6EDF7] text-xs">
                  Demo Mode (Chaos &amp; Fault Injection)
                </span>
                <p className="text-[11px] text-[#8B97AB] mt-0.5">
                  Show Chaos and Experiments controls in the sidebar and Overview for local fault injection testing.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={demoModeEnabled}
                onClick={() => setDemoModeEnabled(!demoModeEnabled)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                  demoModeEnabled
                    ? 'bg-[#38BDF8] border-[#38BDF8]'
                    : 'bg-[#0B0E14] border-[#1E2635]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[#E6EDF7] transition-transform mt-[1px] ${
                    demoModeEnabled ? 'translate-x-4 bg-[#0B0E14]' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Human Approval Authority Boundary Config */}
            <div className="pt-3 border-t border-[#1E2635] flex items-center justify-between gap-4">
              <div>
                <span className="font-semibold text-[#E6EDF7] text-xs flex items-center gap-2">
                  Human Approval Gate (Authority Boundary)
                  <span className="px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.04em] uppercase rounded bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/40">
                    HIGH-RISK ACTIONS
                  </span>
                </span>
                <p className="text-[11px] text-[#8B97AB] mt-0.5">
                  Requires manual operator sign-off in the Recovery console before executing high-risk actions.
                </p>
              </div>
              <span className="px-2 py-0.5 bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/40 rounded text-[10px] font-semibold tracking-[0.04em] uppercase shrink-0">
                ENFORCED
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-[#1E2635] flex items-center justify-between">
            <button
              onClick={resetDemoState}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 bg-[#0B0E14] hover:bg-[#181F2E] text-[#E6EDF7] border border-[#1E2635] rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#8B97AB]" />
              <span>RESET STATE</span>
            </button>

            <button
              onClick={handleSave}
              className="flex items-center space-x-1.5 px-4 py-1.5 bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0B0E14] rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
