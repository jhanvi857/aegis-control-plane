import React, { useState, useRef, useEffect } from 'react';
import {
  Shield,
  Clock,
  RotateCcw,
  FileText,
  Bell,
  LogOut,
  ChevronDown,
  MoreHorizontal,
} from 'lucide-react';
import { useTelemetryStore, calculateSystemRisk } from '../store/useTelemetryStore';
import { useAuthStore } from '../store/useAuthStore';
import { useDemoModeStore } from '../store/useDemoModeStore';
import { IncidentReportModal } from './IncidentReportModal';

export const Navbar: React.FC = () => {
  const {
    services,
    activeFaults,
    alerts,
    resetDemoState,
    isTimeTravelActive,
    setTimeTravelActive,
    isConnectedToBackend,
  } = useTelemetryStore();
  const { user, logout } = useAuthStore();
  const { demoModeEnabled } = useDemoModeStore();

  const safeServices = services || [];
  const safeFaults = activeFaults || [];
  const safeAlerts = alerts || [];

  const [showReportModal, setShowReportModal] = useState(false);
  const [showAlertsDropdown, setShowAlertsDropdown] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasFreshData = safeServices.some((s) => s.dataStatus === 'fresh');
  const risk = calculateSystemRisk(safeServices, safeFaults);
  const isCritical = hasFreshData && risk >= 80;
  const isDegraded = hasFreshData && risk >= 40 && risk < 80;

  const statusLabel = !isConnectedToBackend
    ? 'Offline'
    : !hasFreshData
      ? 'Live · waiting'
      : isCritical
        ? 'Critical'
        : isDegraded
          ? 'Degraded'
          : 'Live';

  const statusDotClass = !isConnectedToBackend || !hasFreshData
    ? 'bg-[#9CA3AF]'
    : isCritical
      ? 'bg-[#F2495C]'
      : isDegraded
        ? 'bg-[#FF9830]'
        : 'bg-[#73BF69]';

  const activeAlertsCount = safeAlerts.filter((a) => !a.resolved).length;

  return (
    <>
      <header className="h-14 bg-[#232427] border-b border-[#33353A] px-5 flex items-center justify-between sticky top-0 z-40">
        {/* Left: Logo + Global Status + Optional Demo Pill */}
        <div className="flex items-center gap-4">
          <a
            href="#/overview"
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] rounded"
          >
            <div className="w-8 h-8 bg-[#121114] border border-[#33353A] rounded flex items-center justify-center">
              <Shield className="w-4.5 h-4.5 text-[#3C8BCE]" />
            </div>
            <span className="font-inter font-semibold text-white tracking-tight text-[#E5E7EB] text-lg">
              Aegis
            </span>
          </a>

          <div className="h-5 w-px bg-[#33353A]" />

          {/* Single Global Status Pill */}
          <div
            className="inline-flex items-center gap-2 px-3 py-1 rounded bg-[#121114] border border-[#33353A] text-sm text-[#E5E7EB]"
            title={`System status: ${statusLabel}`}
          >
            <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
            <span>{statusLabel}</span>
          </div>

          {demoModeEnabled && (
            <span className="px-2 py-0.5 rounded bg-[#121114] border border-[#33353A] text-sm font-medium text-[#FF9830]">
              Demo
            </span>
          )}
        </div>

        {/* Right: More Dropdown + Alerts + User Menu */}
        <div className="flex items-center gap-2 font-sans">

          {/* More Dropdown (Replay, Report, Reset) */}
          <div className="relative" ref={moreRef}>
            <button
              type="button"
              onClick={() => setShowMoreMenu((prev) => !prev)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#121114] hover:bg-[#2A2B2F] border border-[#33353A] text-sm text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              <MoreHorizontal className="w-3.5 h-3.5 text-[#9CA3AF]" />
              <span>More</span>
              <ChevronDown className="w-3 h-3 text-[#9CA3AF]" />
            </button>

            {showMoreMenu && (
              <div className="absolute right-0 mt-1.5 w-44 bg-[#232427] border border-[#33353A] rounded py-1 z-50 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setTimeTravelActive(!isTimeTravelActive);
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#E5E7EB] hover:bg-[#2A2B2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                >
                  <Clock className="w-3.5 h-3.5 text-[#9CA3AF]" />
                  <span>{isTimeTravelActive ? 'Exit Replay' : 'Telemetry Replay'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowReportModal(true);
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#E5E7EB] hover:bg-[#2A2B2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                >
                  <FileText className="w-3.5 h-3.5 text-[#9CA3AF]" />
                  <span>Incident Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetDemoState();
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#E5E7EB] hover:bg-[#2A2B2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#9CA3AF]" />
                  <span>Reset State</span>
                </button>
              </div>
            )}
          </div>

          {/* Alerts Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAlertsDropdown(!showAlertsDropdown)}
              aria-label="Toggle live alerts"
              className="relative p-1.5 text-[#9CA3AF] hover:text-[#E5E7EB] bg-[#121114] border border-[#33353A] hover:bg-[#2A2B2F] rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            >
              <Bell className="w-4 h-4" />
              {activeAlertsCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-[#F2495C] text-white text-sm font-mono font-semibold w-4 h-4 rounded-full flex items-center justify-center border border-[#232427]">
                  {activeAlertsCount}
                </span>
              )}
            </button>

            {showAlertsDropdown && (
              <div className="absolute right-0 mt-1.5 w-80 bg-[#232427] border border-[#33353A] rounded z-50 p-3 font-sans text-sm">
                <div className="flex items-center justify-between border-b border-[#33353A] pb-2 mb-2.5">
                  <span className="font-medium text-[#E5E7EB]">
                    Alerts ({activeAlertsCount} active)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAlertsDropdown(false)}
                    className="text-[#9CA3AF] hover:text-[#E5E7EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE] rounded px-1"
                  >
                    Close
                  </button>
                </div>

                <div className="max-h-60 overflow-y-auto space-y-2">
                  {safeAlerts.length === 0 ? (
                    <div className="text-[#9CA3AF] text-center py-4">No active alerts</div>
                  ) : (
                    safeAlerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="p-2.5 rounded bg-[#121114] border border-[#33353A]"
                      >
                        <div className="flex justify-between items-center text-sm text-[#9CA3AF] mb-1">
                          <span className="font-medium text-[#E5E7EB] flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${alert.severity === 'critical'
                                ? 'bg-[#F2495C]'
                                : alert.severity === 'warning'
                                  ? 'bg-[#FF9830]'
                                  : 'bg-[#73BF69]'
                                }`}
                            />
                            {alert.serviceName}
                          </span>
                          <span className="font-mono">{alert.timestamp}</span>
                        </div>
                        <p className="text-[#E5E7EB]">{alert.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Menu */}
          {user && (
            <div className="flex items-center gap-2 bg-[#121114] border border-[#33353A] pl-2 pr-1.5 py-1 rounded">
              <div className="w-5 h-5 rounded bg-[#2A2B2F] border border-[#33353A] flex items-center justify-center text-[#E5E7EB] text-sm font-semibold">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <span className="hidden lg:inline text-sm text-[#E5E7EB]">
                {user.name}
              </span>
              <button
                type="button"
                onClick={logout}
                title="Sign out"
                aria-label="Sign out"
                className="p-1 hover:bg-[#2A2B2F] text-[#9CA3AF] hover:text-[#F2495C] rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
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
