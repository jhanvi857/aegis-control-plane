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
      <div className="p-4 rounded bg-[#0B0E14] border border-[#1E2635] space-y-2 text-xs">
        <h3 className="font-semibold text-[#E6EDF7] text-sm border-b border-[#1E2635] pb-2">
          Service Configuration Review
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[#8B97AB]">ID:</span>{' '}
            <span className="font-mono text-[#E6EDF7]">{id}</span>
          </div>
          <div>
            <span className="text-[#8B97AB]">Display Name:</span>{' '}
            <span className="text-[#E6EDF7] font-medium">{name}</span>
          </div>
          <div>
            <span className="text-[#8B97AB]">Namespace:</span>{' '}
            <span className="font-mono text-[#E6EDF7]">{namespace}</span>
          </div>
          <div>
            <span className="text-[#8B97AB]">Tier:</span>{' '}
            <span className="font-mono uppercase text-[#E6EDF7]">{tier}</span>
          </div>
          <div>
            <span className="text-[#8B97AB]">Telemetry Engine:</span>{' '}
            <span className="font-semibold text-[#38BDF8]">{sourceType}</span>
          </div>
          <div>
            <span className="text-[#8B97AB]">Monitoring Mode:</span>{' '}
            <span className="font-semibold text-[#F59E0B] uppercase">{monitoringMode}</span>
          </div>
          <div>
            <span className="text-[#8B97AB]">Recovery Status:</span>{' '}
            <span className={hasRecovery ? 'text-[#22C55E] font-semibold' : 'text-[#8B97AB]'}>
              {hasRecovery ? `${recoveryRuntime} (${allowedActions.join(', ')})` : 'Observe-Only'}
            </span>
          </div>
        </div>
      </div>

      {!testResult?.success && monitoringMode !== 'ignore' && (!isEditing || Boolean(testResult)) && (
        <div className="p-3 bg-[#F59E0B]/10 border border-[#F59E0B]/40 rounded text-[#F59E0B] text-[11px] flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Warning: Telemetry source connection has not been verified yet. This service will show as &quot;Unconnected&quot; until telemetry samples arrive.
          </span>
        </div>
      )}
    </div>
  );
};
