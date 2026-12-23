import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { MonitoringMode, TestConnectionResponse } from '../../api/registry';

interface WizardStepReviewProps {
  id: string;
  name: string;
  namespace: string;
  tier: string;
  sourceType: string;
  monitoringMode: MonitoringMode;
  hasRecovery: boolean;
  recoveryRuntime: string;
  allowedActions: string[];
  testResult: TestConnectionResponse | null;
  isEditing: boolean;
}

export const WizardStepReview: React.FC<WizardStepReviewProps> = ({
  id,
  name,
  namespace,
  tier,
  sourceType,
  monitoringMode,
  hasRecovery,
  recoveryRuntime,
  allowedActions,
  testResult,
  isEditing,
}) => {
  return (
    <div className="space-y-3.5">
      <div className="p-4 rounded bg-[#1D1D1F] border border-[#33353A] space-y-2 text-xs">
        <h3 className="font-semibold text-[#E5E7EB] text-sm border-b border-[#33353A] pb-2">
          Service Configuration Review
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[#9CA3AF]">ID:</span>{' '}
            <span className="font-mono text-[#E5E7EB]">{id}</span>
          </div>
          <div>
            <span className="text-[#9CA3AF]">Display Name:</span>{' '}
            <span className="text-[#E5E7EB] font-medium">{name}</span>
          </div>
          <div>
            <span className="text-[#9CA3AF]">Namespace:</span>{' '}
            <span className="font-mono text-[#E5E7EB]">{namespace}</span>
          </div>
          <div>
            <span className="text-[#9CA3AF]">Tier:</span>{' '}
            <span className="font-mono uppercase text-[#E5E7EB]">{tier}</span>
          </div>
          <div>
            <span className="text-[#9CA3AF]">Telemetry Engine:</span>{' '}
            <span className="font-semibold text-[#3C8BCE]">{sourceType}</span>
          </div>
          <div>
            <span className="text-[#9CA3AF]">Monitoring Mode:</span>{' '}
            <span className="font-semibold text-[#FF9830] uppercase">{monitoringMode}</span>
          </div>
          <div>
            <span className="text-[#9CA3AF]">Recovery Status:</span>{' '}
            <span className={hasRecovery ? 'text-[#73BF69] font-semibold' : 'text-[#9CA3AF]'}>
              {hasRecovery ? `${recoveryRuntime} (${allowedActions.join(', ')})` : 'Observe-Only'}
            </span>
          </div>
        </div>
      </div>

      {!testResult?.success && monitoringMode !== 'ignore' && (!isEditing || Boolean(testResult)) && (
        <div className="p-3 bg-[#232427] border border-[#FF9830]/40 rounded text-[#FF9830] text-[13px] flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Warning: Telemetry source connection has not been verified yet. This service will show as &quot;Unconnected&quot; until telemetry samples arrive.
          </span>
        </div>
      )}
    </div>
  );
};
