import React, { useState, useEffect, useMemo } from 'react';
import {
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
    <div className="p-6 space-y-5 font-sans">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#33353A] pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#E5E7EB]">Services</h1>
          <p className="text-sm text-[#9CA3AF] mt-0.5">
            Registered services, adapters, declared recovery capabilities, and telemetry freshness
          </p>
        </div>

        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => setImportExportOpen(true)}
            className="px-3 py-1.5 rounded bg-[#232427] hover:bg-[#2A2B2F] border border-[#33353A] text-[#E5E7EB] flex items-center space-x-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
          >
            <Upload className="w-3.5 h-3.5 text-[#9CA3AF]" />
            <span>Import / Export</span>
          </button>

          <button
            onClick={loadServices}
            className="p-2 rounded bg-[#232427] hover:bg-[#2A2B2F] border border-[#33353A] text-[#9CA3AF] hover:text-[#E5E7EB] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
            title="Refresh services"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#3C8BCE]' : ''}`} />
          </button>

          {isOperator && (
            <button
              onClick={() => {
                setEditingService(null);
                setWizardOpen(true);
              }}
              className="px-4 py-1.5 rounded bg-[#3C8BCE] hover:bg-[#4E99D9] text-[#1D1D1F] flex items-center space-x-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C8BCE]"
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
        <div className="p-3 rounded border border-[#F2495C]/50 bg-[#232427] text-sm text-[#F2495C] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Test Notice Toast */}
      {testNotice && (
        <div
          className={`p-3 rounded text-sm flex items-center space-x-2 border ${
            testNotice.success
              ? 'bg-[#232427] border-[#73BF69]/40 text-[#73BF69]'
              : 'bg-[#232427] border-[#F2495C]/40 text-[#F2495C]'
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
        <div className="p-6 rounded bg-[#232427] border border-[#33353A] text-sm text-[#9CA3AF]">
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
