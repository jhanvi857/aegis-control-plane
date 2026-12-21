import React from 'react';

interface WizardStepBasicsProps {
  isEditing: boolean;
  id: string;
  setId: (v: string) => void;
  name: string;
  setName: (v: string) => void;
  namespace: string;
  setNamespace: (v: string) => void;
  tier: string;
  setTier: (v: string) => void;
  type: string;
  setType: (v: string) => void;
  owner: string;
  setOwner: (v: string) => void;
  tagsStr: string;
  setTagsStr: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
}

export const WizardStepBasics: React.FC<WizardStepBasicsProps> = ({
  isEditing,
  id,
  setId,
  name,
  setName,
  namespace,
  setNamespace,
  tier,
  setTier,
  type,
  setType,
  owner,
  setOwner,
  tagsStr,
  setTagsStr,
  description,
  setDescription,
}) => {
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-[#E6EDF7] font-semibold mb-1">Service ID (kebab-case) *</label>
          <input
            type="text"
            disabled={isEditing}
            value={id}
            onChange={(e) => setId(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''))}
            placeholder="order-processor"
            className="w-full bg-[#0B0E14] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8] disabled:opacity-50 font-mono"
          />
        </div>
        <div>
          <label className="block text-[#E6EDF7] font-semibold mb-1">Display Name *</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Order Processing Service"
            className="w-full bg-[#0B0E14] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="block text-[#E6EDF7] font-semibold mb-1">Namespace</label>
          <input
            type="text"
            value={namespace}
            onChange={(e) => setNamespace(e.target.value)}
            placeholder="default"
            className="w-full bg-[#0B0E14] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
          />
        </div>
        <div>
          <label className="block text-[#E6EDF7] font-semibold mb-1">Tier</label>
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            className="w-full bg-[#0B0E14] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
          >
            <option value="tier-1">Tier 1 — Mission Critical</option>
            <option value="tier-2">Tier 2 — Standard Service</option>
            <option value="tier-3">Tier 3 — Background / Async</option>
          </select>
        </div>
        <div>
          <label className="block text-[#E6EDF7] font-semibold mb-1">Workload Type</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="w-full bg-[#0B0E14] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
          >
            <option value="service">Microservice</option>
            <option value="gateway">API Gateway</option>
            <option value="database">Database</option>
            <option value="cache">Cache</option>
            <option value="queue">Message Queue</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-[#E6EDF7] font-semibold mb-1">Owner / Team Email</label>
          <input
            type="text"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            placeholder="platform-team@company.internal"
            className="w-full bg-[#0B0E14] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
          />
        </div>
        <div>
          <label className="block text-[#E6EDF7] font-semibold mb-1">Tags (comma separated)</label>
          <input
            type="text"
            value={tagsStr}
            onChange={(e) => setTagsStr(e.target.value)}
            placeholder="api, grpc, core"
            className="w-full bg-[#0B0E14] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
          />
        </div>
      </div>

      <div>
        <label className="block text-[#E6EDF7] font-semibold mb-1">Description</label>
        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Core business service component processing inbound requests"
          className="w-full bg-[#0B0E14] border border-[#1E2635] rounded px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
        />
      </div>
    </div>
  );
};
