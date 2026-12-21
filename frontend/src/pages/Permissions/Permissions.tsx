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
      <div className="p-4 bg-[#121722] border border-[#1E2635] rounded space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E6EDF7]">Application Permissions</h2>
            <p className="text-xs text-[#8B97AB]">
              Control execution mode and allowed recovery actions per service.
            </p>
          </div>
          <select
            value={selected?.id || ''}
            onChange={(e) => setSelected(apps.find((app) => app.id === e.target.value) || null)}
            className="rounded bg-[#0B0E14] border border-[#1E2635] px-3 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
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
          <div className="p-2.5 rounded border border-[#EF4444]/50 bg-[#EF4444]/10 text-xs text-[#EF4444]">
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
    <div className="rounded bg-[#121722] border border-[#1E2635] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-sm text-[#E6EDF7]">
          {service.name} <span className="font-mono text-xs text-[#8B97AB]">({service.id})</span>
        </div>
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as AppService['mode'])}
          className="rounded bg-[#0B0E14] border border-[#1E2635] px-2.5 py-1.5 text-xs text-[#E6EDF7] focus:outline-none focus:border-[#38BDF8]"
        >
          <option value="observe">Observe</option>
          <option value="recommend">Recommend</option>
          <option value="execute">Execute with approval</option>
          <option value="auto_low">Auto low-risk</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-3">
        {actions.map((action) => (
          <label key={action} className="flex items-center gap-1.5 text-xs font-mono text-[#E6EDF7] cursor-pointer">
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
              className="accent-[#38BDF8]"
            />
            {action}
          </label>
        ))}
      </div>
      <button
        onClick={() => onSave(service, mode, allowed)}
        className="rounded bg-[#38BDF8] hover:bg-[#7DD3FC] px-3 py-1.5 text-xs font-semibold text-[#0B0E14] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
      >
        Save permissions
      </button>
    </div>
  );
};
