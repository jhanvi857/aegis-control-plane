import React from 'react';
import { registryApi, type TestConnectionResponse } from '../../api/registry';

interface WizardStepRecoveryProps {
  id: string;
  hasRecovery: boolean;
  setHasRecovery: (v: boolean) => void;
  recoveryExecutor: 'webhook' | 'docker';
  setRecoveryExecutor: (v: 'webhook' | 'docker') => void;
  recoveryTarget: string;
  setRecoveryTarget: (v: string) => void;
  recoveryBaseUrl: string;
  setRecoveryBaseUrl: (v: string) => void;
  recoveryAuthToken: string;
  setRecoveryAuthToken: (v: string) => void;
  allowedActions: string[];
  onToggleAction: (action: string) => void;
  testing: boolean;
  setTesting: (v: boolean) => void;
  setErrorMsg: (v: string | null) => void;
  setTestResult: (v: TestConnectionResponse | null) => void;
}

const RECOVERY_ACTION_OPTIONS = [
  { id: 'scale', label: 'Scale Replicas', desc: 'Adjust replica count on thread exhaustion' },
  { id: 'restart', label: 'Restart Pod/Container', desc: 'Restart on fatal deadlock or memory leak' },
  { id: 'increase_pool', label: 'Increase Connection Pool', desc: 'Expand DB pool during lock pressure' },
  { id: 'flush_cache', label: 'Flush Cache', desc: 'Evict stale entries on cache inconsistency' },
  { id: 'reroute', label: 'Reroute Traffic', desc: 'Divert requests to backup node on degraded latency' },
];

export const WizardStepRecovery: React.FC<WizardStepRecoveryProps> = ({
  id,
  hasRecovery,
  setHasRecovery,
  recoveryExecutor,
  setRecoveryExecutor,
  recoveryTarget,
  setRecoveryTarget,
  recoveryBaseUrl,
  setRecoveryBaseUrl,
  recoveryAuthToken,
  setRecoveryAuthToken,
  allowedActions,
  onToggleAction,
  testing,
  setTesting,
  setErrorMsg,
  setTestResult,
}) => {
  return (
    <div className="space-y-4">
      <div className="p-3 bg-[#0B0E14] border border-[#1E2635] rounded text-[#8B97AB]">
        <span className="font-semibold text-[#E6EDF7]">Optional Recovery Binding:</span> Configure a public customer webhook. Aegis calls it server-side only after the approval gate. Services without a recovery binding remain strictly{' '}
        <span className="text-[#F59E0B] font-medium">Observe-Only</span>.
      </div>

      <label className="flex items-center space-x-2 cursor-pointer">
        <input
          type="checkbox"
          checked={hasRecovery}
          onChange={(e) => setHasRecovery(e.target.checked)}
          className="rounded border-[#1E2635] accent-[#38BDF8]"
        />
        <span className="text-[#E6EDF7] font-semibold">Enable Orchestrator Recovery Binding</span>
      </label>

      {hasRecovery && (
        <div className="p-4 rounded bg-[#0B0E14] border border-[#1E2635] space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[#E6EDF7] font-semibold mb-1">Target Runtime</label>
              <select
                value={recoveryExecutor}
                onChange={(e) => setRecoveryExecutor(e.target.value as 'webhook' | 'docker')}
                className="w-full bg-[#121722] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
              >
                <option value="webhook">Customer Webhook</option>
                <option value="docker">Docker (explicit opt-in)</option>
              </select>
            </div>
            <div>
              <label className="block text-[#E6EDF7] font-semibold mb-1">Target Workload Identifier</label>
              <input
                type="text"
                value={recoveryTarget}
                onChange={(e) => setRecoveryTarget(e.target.value)}
                placeholder="optional workload label"
                className="w-full bg-[#121722] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] font-mono focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
          </div>

          {recoveryExecutor === 'webhook' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#E6EDF7] font-semibold mb-1">Public service URL *</label>
                  <input
                    type="url"
                    value={recoveryBaseUrl}
                    onChange={(e) => setRecoveryBaseUrl(e.target.value)}
                    placeholder="https://service.example.com"
                    className="w-full bg-[#121722] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] font-mono focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-[#E6EDF7] font-semibold mb-1">Admin token (stored server-side)</label>
                  <input
                    type="password"
                    value={recoveryAuthToken}
                    onChange={(e) => setRecoveryAuthToken(e.target.value)}
                    placeholder="X-Admin-Token"
                    className="w-full bg-[#121722] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] font-mono focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={testing || !recoveryBaseUrl}
                onClick={async () => {
                  setTesting(true);
                  setErrorMsg(null);
                  try {
                    const result = await registryApi.testRecoveryConnection(id || 'test', {
                      executor: recoveryExecutor,
                      baseUrl: recoveryBaseUrl,
                      authToken: recoveryAuthToken,
                      allowedActions,
                    });
                    if (!result.success) setErrorMsg(result.error || 'Recovery endpoint is unreachable');
                    else setTestResult({ success: true, errors: [] });
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Recovery endpoint is unreachable');
                  } finally {
                    setTesting(false);
                  }
                }}
                className="px-3 py-1.5 rounded bg-[#181F2E] hover:bg-[#1E2635] border border-[#1E2635] disabled:opacity-50 text-[#E6EDF7] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                {testing ? 'Testing…' : 'Test connection'}
              </button>
            </>
          )}

          <div>
            <label className="block text-[#E6EDF7] font-semibold mb-1.5">Permitted Recovery Actions</label>
            <div className="grid grid-cols-2 gap-2">
              {RECOVERY_ACTION_OPTIONS.map((act) => (
                <label
                  key={act.id}
                  className={`p-2.5 rounded border flex items-start space-x-2 cursor-pointer transition-colors ${
                    allowedActions.includes(act.id)
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#E6EDF7]'
                      : 'bg-[#121722] border-[#1E2635] text-[#8B97AB]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={allowedActions.includes(act.id)}
                    onChange={() => onToggleAction(act.id)}
                    className="mt-0.5 rounded border-[#1E2635] accent-[#38BDF8]"
                  />
                  <div>
                    <div className="font-semibold text-xs text-[#E6EDF7]">{act.label}</div>
                    <div className="text-[10px] text-[#8B97AB]">{act.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
