import React, { useState } from 'react';
import {
  Shield,
  ShieldAlert,
  Clock,
  RotateCcw,
  FileText,
  Bell,
  LogOut,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useTelemetryStore, calculateSystemRisk } from '../store/useTelemetryStore';
import { useAuthStore } from '../store/useAuthStore';
import { IncidentReportModal } from './IncidentReportModal';

export const Navbar: React.FC = () => {
  const {
    services,
    activeFaults,
    alerts,
    resetDemoState,
    isTimeTravelActive,
    setTimeTravelActive,
    systemMode,
    setSystemMode,
  } = useTelemetryStore();
  const { user, logout } = useAuthStore();

  const safeServices = services || [];
  const safeFaults = activeFaults || [];
  const safeAlerts = alerts || [];

  const [showReportModal, setShowReportModal] = useState(false);
  const [showAlertsDropdown, setShowAlertsDropdown] = useState(false);

  const risk = calculateSystemRisk(safeServices, safeFaults);
  const isCritical = risk >= 80;
  const isDegraded = risk >= 40 && risk < 80;

  const activeAlertsCount = safeAlerts.filter((a) => !a.resolved).length;

  return (
    <>
      <header className="h-14 bg-[#121722] border-b border-[#1E2635] px-5 flex items-center justify-between sticky top-0 z-40">
        {/* Brand & Logo */}
        <a
          href="#/overview"
          className="flex items-center space-x-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded"
        >
          <div className="w-7 h-7 bg-[#181F2E] border border-[#1E2635] rounded flex items-center justify-center">
            <Shield className="w-4 h-4 text-[#38BDF8]" />
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="font-sans font-bold text-[16px] tracking-[-0.02em] text-[#E6EDF7]">
              AEGIS
            </span>
            <span className="text-[10px] text-[#8B97AB] font-mono uppercase tracking-wider">
              CONTROL PLANE
            </span>
          </div>
        </a>

        {/* System Health Status Indicator Bar */}
        <div className="hidden md:flex items-center space-x-3 bg-[#0B0E14] border border-[#1E2635] px-3 py-1 rounded">
          <div className="flex items-center space-x-2">
            <span className="text-[10px] font-semibold tracking-[0.04em] uppercase text-[#8B97AB] font-sans">
              SYSTEM
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-semibold tracking-[0.04em] uppercase font-sans border ${
                isCritical
                  ? 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/50'
                  : isDegraded
                  ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50'
                  : 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/50'
              }`}
            >
              {isCritical ? (
                <ShieldAlert className="w-3 h-3" />
              ) : isDegraded ? (
                <AlertTriangle className="w-3 h-3" />
              ) : (
                <CheckCircle2 className="w-3 h-3" />
              )}
              {isCritical ? 'CRITICAL' : isDegraded ? 'WARNING' : 'OPERATIONAL'}
            </span>
          </div>

          <div className="h-3.5 w-px bg-[#1E2635]" />

          <div className="flex items-center space-x-1.5 text-[10px] font-sans">
            <span className="font-semibold uppercase tracking-[0.04em] text-[#8B97AB]">RISK:</span>
            <span
              className={`font-mono text-xs font-semibold ${
                risk > 70
                  ? 'text-[#EF4444]'
                  : risk > 30
                  ? 'text-[#F59E0B]'
                  : 'text-[#22C55E]'
              }`}
            >
              {risk}%
            </span>
          </div>

          {activeFaults.length > 0 && (
            <>
              <div className="h-3.5 w-px bg-[#1E2635]" />
              <div className="flex items-center space-x-1.5 text-[10px] text-[#EF4444] font-sans font-semibold tracking-[0.04em] uppercase">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span className="font-mono">FAULTS ({activeFaults.length})</span>
              </div>
            </>
          )}

          {/* Mode Indicator Pill (DEMO MODE vs LIVE CLUSTER) */}
          {systemMode && (
            <>
              <div className="h-3.5 w-px bg-[#1E2635]" />
              <div className="flex items-center space-x-1.5 text-[10px] font-sans">
                {systemMode.demoMode ? (
                  <div className="flex items-center space-x-1.5 bg-[#F59E0B]/15 border border-[#F59E0B]/50 px-2 py-0.5 rounded text-[#F59E0B]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
                    <span className="font-semibold uppercase tracking-wider">DEMO SIMULATION</span>
                    <button
                      onClick={() => setSystemMode(false)}
                      className="ml-1 text-[9px] uppercase px-1.5 py-0.5 bg-[#181F2E] hover:bg-[#1E2635] text-[#E6EDF7] rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                      title="Switch to Real Telemetry Mode"
                    >
                      Go Live
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center space-x-1.5 bg-[#22C55E]/15 border border-[#22C55E]/50 px-2 py-0.5 rounded text-[#22C55E]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" />
                    <span className="font-semibold uppercase tracking-wider">
                      LIVE ({systemMode.clusterId || 'primary'})
                    </span>
                    <button
                      onClick={() => setSystemMode(true)}
                      className="ml-1 text-[9px] uppercase px-1.5 py-0.5 bg-[#181F2E] hover:bg-[#1E2635] text-[#E6EDF7] rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                      title="Switch to Simulated Demo Mode"
                    >
                      Demo
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Global Toolbar Quick Controls */}
        <div className="flex items-center space-x-2 font-sans">
          {/* Time Travel Replay Toggle Button */}
          <button
            onClick={() => setTimeTravelActive(!isTimeTravelActive)}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              isTimeTravelActive
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/60'
                : 'bg-[#0B0E14] text-[#8B97AB] border-[#1E2635] hover:bg-[#181F2E] hover:text-[#E6EDF7]'
            }`}
            title="Scrub back through telemetry history"
          >
            <Clock className={`w-3.5 h-3.5 ${isTimeTravelActive ? 'text-[#38BDF8]' : 'text-[#8B97AB]'}`} />
            <span>{isTimeTravelActive ? 'REPLAY: ON' : 'REPLAY'}</span>
          </button>

          {/* Incident Report Modal Button */}
          <button
            onClick={() => setShowReportModal(true)}
            className="flex items-center space-x-1.5 bg-[#0B0E14] hover:bg-[#181F2E] text-[#E6EDF7] border border-[#1E2635] px-2.5 py-1.5 rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <FileText className="w-3.5 h-3.5 text-[#8B97AB]" />
            <span className="hidden sm:inline">REPORT</span>
          </button>

          {/* Reset System State Button */}
          <button
            onClick={resetDemoState}
            className="flex items-center space-x-1.5 bg-[#0B0E14] hover:bg-[#181F2E] text-[#E6EDF7] border border-[#1E2635] px-2.5 py-1.5 rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            title="Reset system to healthy baseline"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#8B97AB]" />
            <span className="hidden lg:inline">RESET</span>
          </button>

          {/* Alert Bell Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowAlertsDropdown(!showAlertsDropdown)}
              aria-label="Toggle live alerts"
              className="relative p-2 text-[#8B97AB] hover:text-[#E6EDF7] bg-[#0B0E14] border border-[#1E2635] hover:bg-[#181F2E] rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              <Bell className="w-4 h-4" />
              {activeAlertsCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-[#EF4444] text-white text-[10px] font-mono font-semibold w-4 h-4 rounded-full flex items-center justify-center border border-[#121722]">
                  {activeAlertsCount}
                </span>
              )}
            </button>

            {showAlertsDropdown && (
              <div className="absolute right-0 mt-2 w-80 bg-[#121722] border border-[#1E2635] rounded z-50 p-4 font-sans text-xs">
                <div className="flex items-center justify-between border-b border-[#1E2635] pb-2.5 mb-3">
                  <span className="font-semibold text-[#E6EDF7] uppercase tracking-wide">
                    Live Alerts ({activeAlertsCount} Active)
                  </span>
                  <button
                    onClick={() => setShowAlertsDropdown(false)}
                    className="text-[#8B97AB] hover:text-[#E6EDF7] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded px-1"
                  >
                    Close
                  </button>
                </div>

                <div className="max-h-60 overflow-y-auto space-y-2">
                  {safeAlerts.length === 0 ? (
                    <div className="text-[#8B97AB] text-center py-4">No active system alerts</div>
                  ) : (
                    safeAlerts.map((alert) => (
                      <div
                        key={alert.id}
                        className={`p-2.5 rounded border ${
                          alert.severity === 'critical'
                            ? 'bg-[#EF4444]/10 border-[#EF4444]/50 text-[#EF4444]'
                            : alert.severity === 'warning'
                            ? 'bg-[#F59E0B]/10 border-[#F59E0B]/50 text-[#F59E0B]'
                            : 'bg-[#22C55E]/10 border-[#22C55E]/50 text-[#22C55E]'
                        }`}
                      >
                        <div className="flex justify-between items-center text-[10px] text-[#8B97AB] mb-1">
                          <span className="font-semibold text-[#E6EDF7]">{alert.serviceName}</span>
                          <span className="font-mono">{alert.timestamp}</span>
                        </div>
                        <p className="text-[#E6EDF7]">{alert.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-[#1E2635]" />

          {/* Authenticated Operator Profile Chip */}
          {user && (
            <div className="flex items-center space-x-2 bg-[#0B0E14] border border-[#1E2635] pl-2.5 pr-1.5 py-1 rounded">
              <div className="w-6 h-6 rounded bg-[#38BDF8]/15 border border-[#38BDF8]/40 flex items-center justify-center text-[#38BDF8] text-[10px] font-bold">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <div className="hidden lg:block text-left">
                <div className="text-[11px] font-semibold text-[#E6EDF7] leading-tight">
                  {user.name}
                </div>
                <div className="text-[9px] font-mono text-[#8B97AB] leading-tight uppercase">
                  {user.role === 'viewer' ? 'operator' : user.role}
                </div>
              </div>
              <button
                onClick={logout}
                title="Sign Out of Operator Console"
                aria-label="Sign out"
                className="p-1 hover:bg-[#181F2E] text-[#8B97AB] hover:text-[#EF4444] rounded transition-colors ml-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {showReportModal && (
        <IncidentReportModal onClose={() => setShowReportModal(false)} />
      )}
    </>
  );
};
