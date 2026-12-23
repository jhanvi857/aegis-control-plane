import React, { useEffect, useState } from 'react';
import { appsApi, type Application, type AppService } from '../../api/apps';

const actions = ['RESTART', 'SCALE_UP', 'REROUTE_TRAFFIC', 'FLUSH_CACHE', 'INCREASE_POOL'];

export const Permissions: React.FC = () => {
  const [apps, setApps] = useState<Application[]>([]);
  const [selected, setSelected] = useState<Application | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    appsApi.list().then(setApps).catch((e) => setError(e.message));
  }, []);

  const save = async (service: AppService, mode: AppService['mode'], allowed_actions: string[]) => {
    if (!selected) return;
    try {
      await appsApi.updatePermissions(selected.id, service.id, mode, allowed_actions);
      const refreshed = await appsApi.get(selected.id);
      setSelected(refreshed);
      setApps(apps.map((app) => (app.id === refreshed.id ? refreshed : app)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Permission update failed');
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-4 bg-[#232427] border border-[#33353A] rounded space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E5E7EB]">Application Permissions</h2>
            <p className="text-sm text-[#9CA3AF]">
              Control execution mode and allowed recovery actions per service.
            </p>
          </div>
          <select
            value={selected?.id || ''}
            onChange={(e) => setSelected(apps.find((app) => app.id === e.target.value) || null)}
            className="rounded bg-[#1D1D1F] border border-[#33353A] px-3 py-1.5 text-sm text-[#E5E7EB] focus:outline-none focus:border-[#3C8BCE]"
          >
            <option value="">Select application</option>
            {apps.map((app) => (
              <option key={app.id} value={app.id}>
                {app.name}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <div className="p-2.5 rounded border border-[#F2495C]/50 bg-[#232427] text-sm text-[#F2495C]">
            {error}
          </div>
        )}
      </div>

      {selected?.services.map((service) => (
        <PermissionRow key={service.id} service={service} onSave={save} />
      ))}
    </div>
  );
};

const PermissionRow: React.FC<{
  service: AppService;
  onSave: (service: AppService, mode: AppService['mode'], actions: string[]) => void;
}> = ({ service, onSave }) => {
  const [mode, setMode] = useState(service.mode);
  const [allowed, setAllowed] = useState(service.allowed_actions);

  return (
    <div className="rounded bg-[#232427] border border-[#33353A] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-sm text-[#E5E7EB]">
          {service.name} <span className="font-mono text-sm text-[#9CA3AF]">({service.id})</span>
        </div>
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as AppService['mode'])}
          className="rounded bg-[#1D1D1F] border border-[#33353A] px-2.5 py-1.5 text-sm text-[#E5E7EB] focus:outline-none focus:border-[#3C8BCE]"
        >
          <option value="observe">Observe</option>
          <option value="recommend">Recommend</option>
          <option value="execute">Execute with approval</option>
          <option value="auto_low">Auto low-risk</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-3">
        {actions.map((action) => (
          <label key={action} className="flex items-center gap-1.5 text-sm font-mono text-[#E5E7EB] cursor-pointer">
            <input
              type="checkbox"
              checked={allowed.includes(action)}
              onChange={() =>
                setAllowed(
                  allowed.includes(action)
                    ? allowed.filter((item) => item !== action)
                    : [...allowed, action]
                )
              }
              className="accent-[#3C8BCE]"
            />
            {action}
          </label>
        ))}
      </div>
      <button
        onClick={() => onSave(service, mode, allowed)}
        className="rounded bg-[#3C8BCE] hover:bg-[#4E99D9] px-3 py-1.5 text-sm font-semibold text-[#1D1D1F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
      >
        Save permissions
      </button>
    </div>
  );
};
