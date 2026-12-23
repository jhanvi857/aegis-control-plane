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
    <aside className="w-64 bg-[#232427] border-r border-[#33353A] flex flex-col justify-between shrink-0 font-sans">
      <div className="py-5">
        <div className="px-4 mb-2.5 text-xs font-semibold text-[#9CA3AF] tracking-wide">
          Control plane
        </div>
        <nav className="space-y-1 px-3" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item.id);
            return (
              <a
                key={item.id}
                href={item.href}
                className={`w-full flex items-center space-x-3 px-3.5 py-2.5 rounded text-[16px] leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${active
                  ? 'bg-[#2A2B2F] text-[#E5E7EB] font-medium border border-[#33353A] border-l-2 border-l-[#3C8BCE]'
                  : 'text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-[#2A2B2F] font-normal border border-transparent'
                  }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[#3C8BCE]' : 'text-[#9CA3AF]'
                    }`}
                />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>

        {demoModeEnabled && (
          <div className="mt-6">
            <div className="px-4 mb-2.5 text-xs font-semibold text-[#9CA3AF] tracking-wide">
              Demo
            </div>
            <nav className="space-y-1 px-3" aria-label="Demo navigation">
              {demoItems.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item.id);
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    className={`w-full flex items-center space-x-3 px-3.5 py-2.5 rounded text-[16px] leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] ${active
                      ? 'bg-[#2A2B2F] text-[#E5E7EB] font-medium border border-[#33353A] border-l-2 border-l-[#3C8BCE]'
                      : 'text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-[#2A2B2F] font-normal border border-transparent'
                      }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[#3C8BCE]' : 'text-[#9CA3AF]'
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
      <div className="p-4 border-t border-[#33353A] bg-[#1D1D1F]">
        <div className="text-[13px] text-[#9CA3AF] space-y-2">
          {systemMode?.clusterId && (
            <div className="flex justify-between items-center">
              <span>Cluster</span>
              <span className="font-mono text-[#E5E7EB] truncate max-w-[116px]">
                {systemMode.clusterId}
              </span>
            </div>
          )}
          <div className="flex justify-between items-center">
            <span>Telemetry</span>
            <span
              className={`font-mono font-semibold text-xs ${isConnectedToBackend ? 'text-[#73BF69]' : 'text-[#FF9830]'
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
