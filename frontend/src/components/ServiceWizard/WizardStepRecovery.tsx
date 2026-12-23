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
      <div className="p-3 bg-[#1D1D1F] border border-[#33353A] rounded text-[#9CA3AF]">
        <span className="font-semibold text-[#E5E7EB]">Optional Recovery Binding:</span> Configure a public customer webhook. Aegis calls it server-side only after the approval gate. Services without a recovery binding remain strictly{' '}
        <span className="text-[#FF9830] font-medium">Observe-Only</span>.
      </div>

      <label className="flex items-center space-x-2 cursor-pointer">
        <input
          type="checkbox"
          checked={hasRecovery}
          onChange={(e) => setHasRecovery(e.target.checked)}
          className="rounded border-[#33353A] accent-[#3C8BCE]"
        />
        <span className="text-[#E5E7EB] font-semibold">Enable Orchestrator Recovery Binding</span>
      </label>

      {hasRecovery && (
        <div className="p-4 rounded bg-[#1D1D1F] border border-[#33353A] space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[#E5E7EB] font-semibold mb-1">Target Runtime</label>
              <select
                value={recoveryExecutor}
                onChange={(e) => setRecoveryExecutor(e.target.value as 'webhook' | 'docker')}
                className="w-full bg-[#232427] border border-[#33353A] rounded px-3 py-1.5 text-xs text-[#E5E7EB] focus:outline-none focus:border-[#3C8BCE]"
              >
                <option value="webhook">Customer Webhook</option>
                <option value="docker">Docker (explicit opt-in)</option>
              </select>
            </div>
            <div>
              <label className="block text-[#E5E7EB] font-semibold mb-1">Target Workload Identifier</label>
              <input
                type="text"
                value={recoveryTarget}
                onChange={(e) => setRecoveryTarget(e.target.value)}
                placeholder="optional workload label"
                className="w-full bg-[#232427] border border-[#33353A] rounded px-3 py-1.5 text-xs text-[#E5E7EB] font-mono focus:outline-none focus:border-[#3C8BCE]"
              />
            </div>
          </div>

          {recoveryExecutor === 'webhook' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#E5E7EB] font-semibold mb-1">Public service URL *</label>
                  <input
                    type="url"
                    value={recoveryBaseUrl}
                    onChange={(e) => setRecoveryBaseUrl(e.target.value)}
                    placeholder="https://service.example.com"
                    className="w-full bg-[#232427] border border-[#33353A] rounded px-3 py-1.5 text-xs text-[#E5E7EB] font-mono focus:outline-none focus:border-[#3C8BCE]"
                  />
                </div>
                <div>
                  <label className="block text-[#E5E7EB] font-semibold mb-1">Admin token (stored server-side)</label>
                  <input
                    type="password"
                    value={recoveryAuthToken}
                    onChange={(e) => setRecoveryAuthToken(e.target.value)}
                    placeholder="X-Admin-Token"
                    className="w-full bg-[#232427] border border-[#33353A] rounded px-3 py-1.5 text-xs text-[#E5E7EB] font-mono focus:outline-none focus:border-[#3C8BCE]"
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
                className="px-3 py-1.5 rounded bg-[#2A2B2F] hover:bg-[#33353A] border border-[#33353A] disabled:opacity-50 text-[#E5E7EB] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
              >
                {testing ? 'Testing…' : 'Test connection'}
              </button>
            </>
          )}

          <div>
            <label className="block text-[#E5E7EB] font-semibold mb-1.5">Permitted Recovery Actions</label>
            <div className="grid grid-cols-2 gap-2">
              {RECOVERY_ACTION_OPTIONS.map((act) => (
                <label
                  key={act.id}
                  className={`p-2.5 rounded border flex items-start space-x-2 cursor-pointer transition-colors ${
                    allowedActions.includes(act.id)
                      ? 'bg-[#232427] border-[#3C8BCE] text-[#E5E7EB]'
                      : 'bg-[#232427] border-[#33353A] text-[#9CA3AF]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={allowedActions.includes(act.id)}
                    onChange={() => onToggleAction(act.id)}
                    className="mt-0.5 rounded border-[#33353A] accent-[#3C8BCE]"
                  />
                  <div>
                    <div className="font-semibold text-xs text-[#E5E7EB]">{act.label}</div>
                    <div className="text-xs text-[#9CA3AF]">{act.desc}</div>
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
