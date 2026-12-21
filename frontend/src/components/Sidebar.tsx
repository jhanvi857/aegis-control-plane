import React from 'react';
import {
  LayoutDashboard,
  GitFork,
  AlertTriangle,
  ShieldCheck,
  Server,
  PlugZap,
  Settings,
  Flame,
  FlaskConical,
} from 'lucide-react';
import type { AppRoute } from '../hooks/useHashRoute';
import { useTelemetryStore } from '../store/useTelemetryStore';
import { useDemoModeStore } from '../store/useDemoModeStore';

interface SidebarProps {
  currentRoute: AppRoute;
}

export const Sidebar: React.FC<SidebarProps> = ({ currentRoute }) => {
  const { isConnectedToBackend, systemMode } = useTelemetryStore();
  const { demoModeEnabled } = useDemoModeStore();

  const demoItems: {
    id: AppRoute;
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'chaos', href: '#/chaos', label: 'Chaos', icon: Flame },
    { id: 'experiments', href: '#/experiments', label: 'Experiments', icon: FlaskConical },
  ];

  const navItems: {
    id: AppRoute;
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'overview', href: '#/overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'topology', href: '#/topology', label: 'Topology', icon: GitFork },
    { id: 'incidents', href: '#/incidents', label: 'Incidents', icon: AlertTriangle },
    { id: 'recovery', href: '#/recovery', label: 'Recovery', icon: ShieldCheck },
    { id: 'services', href: '#/services', label: 'Services', icon: Server },
    { id: 'connections', href: '#/connections', label: 'Connections', icon: PlugZap },
    { id: 'settings', href: '#/settings', label: 'Settings', icon: Settings },
  ];

  const isItemActive = (id: AppRoute) => {
    if (id === 'incidents' && currentRoute === 'incident-detail') return true;
    return currentRoute === id;
  };

  return (
    <aside className="w-56 bg-[#121722] border-r border-[#1E2635] flex flex-col justify-between shrink-0 font-sans">
      <div className="py-4">
        <div className="px-4 mb-2 text-[10px] font-semibold text-[#8B97AB] tracking-[0.08em] uppercase">
          CONTROL PLANE
        </div>
        <nav className="space-y-0.5 px-2" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item.id);
            return (
              <a
                key={item.id}
                href={item.href}
                className={`w-full flex items-center space-x-2.5 px-3 py-1.5 rounded text-[13px] leading-[20px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                  active
                    ? 'bg-[#38BDF8]/10 text-[#E6EDF7] font-semibold border border-[#38BDF8]/50'
                    : 'text-[#8B97AB] hover:text-[#E6EDF7] hover:bg-[#181F2E] font-medium border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#38BDF8]' : 'text-[#8B97AB]'
                  }`}
                />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>

        {demoModeEnabled && (
          <div className="mt-5">
            <div className="px-4 mb-2 text-[10px] font-semibold text-[#8B97AB] tracking-[0.08em] uppercase">
              DEMO
            </div>
            <nav className="space-y-0.5 px-2" aria-label="Demo navigation">
              {demoItems.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item.id);
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    className={`w-full flex items-center space-x-2.5 px-3 py-1.5 rounded text-[13px] leading-[20px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
                      active
                        ? 'bg-[#38BDF8]/10 text-[#E6EDF7] font-semibold border border-[#38BDF8]/50'
                        : 'text-[#8B97AB] hover:text-[#E6EDF7] hover:bg-[#181F2E] font-medium border border-transparent'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#38BDF8]' : 'text-[#8B97AB]'
                      }`}
                    />
                    <span>{item.label}</span>
                  </a>
                );
              })}
            </nav>
          </div>
        )}
      </div>

      {/* Telemetry Connection Footer */}
      <div className="p-3.5 border-t border-[#1E2635] bg-[#0B0E14]">
        <div className="text-[11px] text-[#8B97AB] space-y-1.5">
          {systemMode?.clusterId && (
            <div className="flex justify-between items-center">
              <span>Cluster</span>
              <span className="font-mono text-[#E6EDF7] truncate max-w-[115px]">
                {systemMode.clusterId}
              </span>
            </div>
          )}
          <div className="flex justify-between items-center">
            <span>Telemetry</span>
            <span
              className={`font-mono font-semibold text-[10px] ${
                isConnectedToBackend ? 'text-[#22C55E]' : 'text-[#F59E0B]'
              }`}
            >
              {isConnectedToBackend ? 'CONNECTED' : 'OFFLINE'}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};
