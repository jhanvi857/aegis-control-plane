import { useEffect } from 'react';
import { useTelemetryStore } from './store/useTelemetryStore';
import { Navbar } from './components/Navbar';
import { TopToolbar } from './components/TopToolbar';
import { Sidebar } from './components/Sidebar';
import { SimulationBanner } from './components/SimulationBanner';
import { TimeTravelBar } from './components/TimeTravelBar';
import { useHashRoute } from './hooks/useHashRoute';
import { useDemoModeStore } from './store/useDemoModeStore';
import { useToolbarStore } from './store/useToolbarStore';

import { Dashboard } from './pages/Dashboard/Dashboard';
import { Services } from './pages/Services/Services';
import { TopologyPage } from './pages/Topology/TopologyPage';
import { Incidents } from './pages/Incidents/Incidents';
import { Recovery } from './pages/Recovery/Recovery';
import { Settings } from './pages/Settings/Settings';
import { Connections } from './pages/Connections/Connections';
import { Chaos } from './pages/Chaos/Chaos';
import { Experiments } from './pages/Experiments/Experiments';

import { useAuthStore } from './store/useAuthStore';
import { AuthPage } from './pages/Auth/AuthPage';

export function App() {
  const { route, incidentId, navigate } = useHashRoute();
  const { demoModeEnabled } = useDemoModeStore();
  const { isPaused } = useToolbarStore();
  const { tickTelemetry, fetchInitialData, refreshIntervalMs } = useTelemetryStore();
  const { isAuthenticated } = useAuthStore();

  // Load initial backend state on mount when authenticated
  useEffect(() => {
    if (isAuthenticated) {
      fetchInitialData();
    }
  }, [isAuthenticated, fetchInitialData]);

  // Run live telemetry poll loop when authenticated and not paused
  useEffect(() => {
    if (!isAuthenticated || isPaused) return;
    const interval = setInterval(() => {
      tickTelemetry();
    }, refreshIntervalMs);

    return () => clearInterval(interval);
  }, [isAuthenticated, isPaused, tickTelemetry, refreshIntervalMs]);

  if (!isAuthenticated) {
    return <AuthPage />;
  }

  return (
    <div className="min-h-screen bg-[#121114] text-[#E5E7EB] font-sans flex flex-col antialiased">
      {/* Top Navbar */}
      <Navbar />

      {/* Shared App Toolbar + Breadcrumbs */}
      <TopToolbar currentRoute={route} incidentId={incidentId} />

      {/* Simulation Mode Banner (AEGIS_SIMULATE) */}
      <SimulationBanner />

      {/* Time Travel Replay Banner if active */}
      <TimeTravelBar />

      {/* Main Body Shell */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar Navigation */}
        <Sidebar currentRoute={route} />

        {/* Page Content Container */}
        <main className="flex-1 overflow-y-auto bg-[#121114]">
          {route === 'overview' && <Dashboard onNavigate={navigate} />}
          {route === 'topology' && <TopologyPage />}
          {(route === 'incidents' || route === 'incident-detail') && (
            <Incidents incidentId={incidentId} />
          )}
          {route === 'recovery' && <Recovery />}
          {route === 'services' && <Services />}
          {route === 'connections' && <Connections />}
          {route === 'settings' && <Settings />}
          {route === 'chaos' && (demoModeEnabled ? <Chaos /> : <Dashboard onNavigate={navigate} />)}
          {route === 'experiments' && (demoModeEnabled ? <Experiments /> : <Dashboard onNavigate={navigate} />)}
        </main>
      </div>
    </div>
  );
}

export default App;
