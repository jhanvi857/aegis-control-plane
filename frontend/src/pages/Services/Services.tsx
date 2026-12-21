import React, { useState, useEffect, useMemo } from 'react';
import {
  Server,
  Plus,
  RefreshCw,
  AlertTriangle,
  Upload,
  CheckCircle2,
} from 'lucide-react';
import { registryApi, type TopologyServiceItem, type MonitoringMode } from '../../api/registry';
import { ServiceWizardModal } from '../../components/ServiceWizard/ServiceWizardModal';
import { AutoRemediateConfirmModal } from '../../components/GraphBuilder/AutoRemediateConfirmModal';
import { ImportExportModal } from '../../components/GraphBuilder/ImportExportModal';
import { EmptyOnboardingCard } from '../../components/EmptyOnboardingCard';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { ServicesFilterBar } from './ServicesFilterBar';
import { ServicesTable } from './ServicesTable';

export const Services: React.FC = () => {
  const isOperator = true;
  const { tickTelemetry } = useTelemetryStore();

  const [services, setServices] = useState<TopologyServiceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterMode, setFilterMode] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterTier, setFilterTier] = useState<string>('ALL');

  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 15;

  const [wizardOpen, setWizardOpen] = useState<boolean>(false);
  const [editingService, setEditingService] = useState<TopologyServiceItem | null>(null);
  const [autoRemediateTarget, setAutoRemediateTarget] = useState<TopologyServiceItem | null>(null);
  const [importExportOpen, setImportExportOpen] = useState<boolean>(false);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [testNotice, setTestNotice] = useState<{ id: string; success: boolean; msg: string } | null>(null);

  const loadServices = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await registryApi.listServices();
      setServices(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load services');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices();
  }, []);

  const handleTestConnection = async (svc: TopologyServiceItem) => {
    setTestingId(svc.id);
    setTestNotice(null);
    try {
      const res = await registryApi.testConnection(svc.id);
      if (res.success) {
        setTestNotice({
          id: svc.id,
          success: true,
          msg: `Connected! Discovered: ${res.metricsFound?.join(', ')}`,
        });
      } else {
        setTestNotice({
          id: svc.id,
          success: false,
          msg: `Failed: ${res.errors?.join('; ') || 'No response'}`,
        });
      }
      await loadServices();
    } catch (err: any) {
      setTestNotice({
        id: svc.id,
        success: false,
        msg: err.message || 'Connection test failed',
      });
    } finally {
      setTestingId(null);
      setTimeout(() => setTestNotice(null), 5000);
    }
  };

  const handleDeleteService = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete service "${name}" (${id}) from the catalog?`)) return;
    try {
      await registryApi.deleteService(id);
      await loadServices();
      await tickTelemetry();
    } catch (err: any) {
      alert(`Delete failed: ${err.message}`);
    }
  };

  const handleQuickModeChange = async (svc: TopologyServiceItem, newMode: MonitoringMode) => {
    if (newMode === 'auto_remediate') {
      if (!svc.recoveryBinding || svc.recoveryBinding.allowedActions?.length === 0) {
        alert('Cannot enable auto-remediation: Service has no recovery binding configured.');
        return;
      }
      setAutoRemediateTarget(svc);
      return;
    }

    try {
      await registryApi.updateService(svc.id, { monitoringMode: newMode });
      await loadServices();
    } catch (err: any) {
      alert(`Mode update failed: ${err.message}`);
    }
  };

  const confirmAutoRemediate = async () => {
    if (!autoRemediateTarget) return;
    try {
      await registryApi.updateService(autoRemediateTarget.id, { monitoringMode: 'auto_remediate' });
      await loadServices();
    } catch (err: any) {
      alert(`Failed to set auto-remediate: ${err.message}`);
    }
  };

  const filteredServices = useMemo(() => {
    return services.filter((s) => {
      if (filterMode !== 'ALL' && s.monitoringMode !== filterMode) return false;
      if (filterStatus !== 'ALL') {
        const status = s.status || 'unconnected';
        if (filterStatus === 'CONNECTED' && status === 'unconnected') return false;
        if (filterStatus === 'UNCONNECTED' && status !== 'unconnected') return false;
        if (filterStatus === 'HEALTHY' && status !== 'healthy' && status !== 'healthy_data') return false;
      }
      if (filterTier !== 'ALL' && s.tier !== filterTier) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return (
          s.name.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          (s.namespace && s.namespace.toLowerCase().includes(q)) ||
          (s.owner && s.owner.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [services, filterMode, filterStatus, filterTier, searchQuery]);

  const totalPages = Math.ceil(filteredServices.length / pageSize) || 1;
  const paginatedServices = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredServices.slice(start, start + pageSize);
  }, [filteredServices, currentPage, pageSize]);

  return (
    <div className="p-6 space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2635] pb-4">
        <div className="flex items-center space-x-2.5">
          <div className="p-2 rounded bg-[#121722] text-[#38BDF8] border border-[#1E2635]">
            <Server className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-[22px] font-semibold text-[#E6EDF7] tracking-[-0.02em]">
              Service Catalog &amp; Registry
            </h1>
            <p className="text-xs text-[#8B97AB]">
              Registered services, adapters, declared recovery capabilities, and telemetry freshness
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => setImportExportOpen(true)}
            className="px-3 py-1.5 rounded bg-[#121722] hover:bg-[#181F2E] border border-[#1E2635] text-[#E6EDF7] flex items-center space-x-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <Upload className="w-3.5 h-3.5 text-[#8B97AB]" />
            <span>Import / Export</span>
          </button>

          <button
            onClick={loadServices}
            className="p-2 rounded bg-[#121722] hover:bg-[#181F2E] border border-[#1E2635] text-[#8B97AB] hover:text-[#E6EDF7] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            title="Refresh services"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#38BDF8]' : ''}`} />
          </button>

          {isOperator && (
            <button
              onClick={() => {
                setEditingService(null);
                setWizardOpen(true);
              }}
              className="px-4 py-1.5 rounded bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0B0E14] flex items-center space-x-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              <Plus className="w-4 h-4" />
              <span>Add Service</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <ServicesFilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        filterMode={filterMode}
        onFilterModeChange={setFilterMode}
        filterStatus={filterStatus}
        onFilterStatusChange={setFilterStatus}
        filterTier={filterTier}
        onFilterTierChange={setFilterTier}
        totalCount={filteredServices.length}
      />

      {/* Error State */}
      {error && (
        <div className="p-3 rounded border border-[#EF4444]/50 bg-[#EF4444]/10 text-xs text-[#EF4444] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Test Notice Toast */}
      {testNotice && (
        <div
          className={`p-3 rounded text-xs flex items-center space-x-2 border ${
            testNotice.success
              ? 'bg-[#22C55E]/10 border-[#22C55E]/40 text-[#22C55E]'
              : 'bg-[#EF4444]/10 border-[#EF4444]/40 text-[#EF4444]'
          }`}
        >
          {testNotice.success ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span className="font-semibold font-mono">{testNotice.id}:</span>
          <span>{testNotice.msg}</span>
        </div>
      )}

      {/* Loading State */}
      {loading && services.length === 0 && (
        <div className="p-6 rounded bg-[#121722] border border-[#1E2635] text-xs text-[#8B97AB]">
          Loading registered services...
        </div>
      )}

      {/* Empty State */}
      {services.length === 0 && !loading && !error && (
        <EmptyOnboardingCard
          title="No Microservices Registered"
          description="Follow these steps to connect telemetry, declare recovery capabilities, and register your services."
        />
      )}

      {/* Services Table */}
      {services.length > 0 && (
        <ServicesTable
          services={paginatedServices}
          isOperator={isOperator}
          testingId={testingId}
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
          onTestConnection={handleTestConnection}
          onQuickModeChange={handleQuickModeChange}
          onEdit={(svc) => {
            setEditingService(svc);
            setWizardOpen(true);
          }}
          onDelete={handleDeleteService}
        />
      )}

      <ServiceWizardModal
        isOpen={wizardOpen}
        onClose={() => {
          setWizardOpen(false);
          setEditingService(null);
        }}
        onSaved={loadServices}
        editService={editingService}
      />

      <AutoRemediateConfirmModal
        isOpen={Boolean(autoRemediateTarget)}
        onClose={() => setAutoRemediateTarget(null)}
        service={autoRemediateTarget}
        blastRadius={autoRemediateTarget?.tags || []}
        onConfirm={confirmAutoRemediate}
      />

      <ImportExportModal
        isOpen={importExportOpen}
        onClose={() => setImportExportOpen(false)}
        onRefreshTopology={loadServices}
      />
    </div>
  );
};
