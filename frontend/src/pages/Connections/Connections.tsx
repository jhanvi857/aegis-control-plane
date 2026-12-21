import React, { useEffect, useState } from 'react';
import { Copy, Check, PlugZap, FileUp } from 'lucide-react';
import { registryApi, type ConnectConfig } from '../../api/registry';
import { appsApi, type AppService } from '../../api/apps';

const emptyService = (): AppService => ({ id: '', name: '', mode: 'recommend', allowed_actions: [] });

export const Connections: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'otel' | 'register'>('otel');
  const [config, setConfig] = useState<ConnectConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Onboarding / Registration state
  const [name, setName] = useState('');
  const [services, setServices] = useState<AppService[]>([emptyService()]);
  const [topologyYaml, setTopologyYaml] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [message, setMessage] = useState('');
  const [yamlFileName, setYamlFileName] = useState('');

  useEffect(() => {
    registryApi.getConnectConfig().then(setConfig).catch((err) => setConfigError(err.message));
  }, []);

  const copy = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const otel = config
    ? [
        `OTEL_EXPORTER_OTLP_ENDPOINT=${config.otlpHttpEndpoint}`,
        'OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf',
        'OTEL_SERVICE_NAME=<any-name>',
        'OTEL_TRACES_EXPORTER=otlp',
        'OTEL_METRICS_EXPORTER=otlp',
        'OTEL_METRIC_EXPORT_INTERVAL=10000',
        'OTEL_RESOURCE_ATTRIBUTES=service.namespace=<optional>,deployment.environment=<optional>',
      ].join('\n')
    : '';

  const updateService = (index: number, patch: Partial<AppService>) =>
    setServices((current) => current.map((service, i) => (i === index ? { ...service, ...patch } : service)));

  const submitRegistration = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const manualServices = topologyYaml.trim() ? [] : services;
      const result = await appsApi.create({
        name,
        services: manualServices,
        topology_yaml: topologyYaml || undefined,
      });
      setApiKey(result.api_key);
      setMessage(result.warning);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Registration failed');
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-5xl font-sans">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2635] pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded bg-[#121722] border border-[#1E2635]">
            <PlugZap className="w-5 h-5 text-[#38BDF8]" />
          </div>
          <div>
            <h1 className="text-[20px] font-semibold text-[#E6EDF7] tracking-[-0.02em]">
              Connections & Onboarding
            </h1>
            <p className="text-xs text-[#8B97AB]">
              Push OpenTelemetry / Prometheus telemetry or register an application with recovery capabilities.
            </p>
          </div>
        </div>

        <div className="flex items-center bg-[#121722] border border-[#1E2635] rounded p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('otel')}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              activeTab === 'otel'
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/50'
                : 'text-[#8B97AB] hover:text-[#E6EDF7]'
            }`}
          >
            Telemetry Intake
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              activeTab === 'register'
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/50'
                : 'text-[#8B97AB] hover:text-[#E6EDF7]'
            }`}
          >
            Register Application
          </button>
        </div>
      </div>

      {activeTab === 'otel' && (
        <div className="space-y-4">
          {configError && (
            <div className="p-3 rounded border border-[#EF4444]/50 bg-[#EF4444]/10 text-xs text-[#EF4444]">
              Failed to load intake configuration: {configError}
            </div>
          )}
          {!config && !configError && (
            <div className="p-6 rounded border border-[#1E2635] bg-[#121722] text-xs text-[#8B97AB]">
              Loading telemetry endpoints...
            </div>
          )}
          {config && (
            <div className="space-y-4">
              <Snippet
                title="OpenTelemetry Environment"
                value={otel}
                copied={copiedKey === 'otel'}
                onCopy={() => copy('otel', otel)}
              />
              <Snippet
                title="Prometheus Scrape Target"
                value={config.scrapeTargetExample}
                copied={copiedKey === 'prom'}
                onCopy={() => copy('prom', config.scrapeTargetExample)}
              />
              <Snippet
                title="Docker Compose"
                value={config.dockerComposeSnippet}
                copied={copiedKey === 'docker'}
                onCopy={() => copy('docker', config.dockerComposeSnippet)}
              />
              <Snippet
                title="Kubernetes Annotations"
                value={Object.entries(config.kubernetesAnnotations)
                  .map(([k, v]) => `${k}: "${v}"`)
                  .join('\n')}
                copied={copiedKey === 'k8s'}
                onCopy={() =>
                  copy(
                    'k8s',
                    Object.entries(config.kubernetesAnnotations)
                      .map(([k, v]) => `${k}: "${v}"`)
                      .join('\n')
                  )
                }
              />
            </div>
          )}
        </div>
      )}

      {activeTab === 'register' && (
        <div className="space-y-5">
          <div className="p-4 rounded bg-[#121722] border border-[#1E2635]">
            <h2 className="text-sm font-semibold text-[#E6EDF7] mb-1">Application Registration</h2>
            <p className="text-xs text-[#8B97AB]">
              Register distributed services and topology. Default permission is recommend-only.
            </p>
          </div>

          <form onSubmit={submitRegistration} className="space-y-4">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Application name (or system_name from YAML)"
              className="w-full rounded bg-[#121722] border border-[#1E2635] px-3 py-2 text-xs text-[#E6EDF7] placeholder-[#8B97AB] focus:outline-none focus:border-[#38BDF8]"
            />

            {!topologyYaml.trim() &&
              services.map((service, index) => (
                <div
                  key={index}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded border border-[#1E2635] bg-[#121722] p-3"
                >
                  <input
                    required
                    value={service.id}
                    onChange={(e) => updateService(index, { id: e.target.value })}
                    placeholder="service id"
                    className="rounded bg-[#0B0E14] border border-[#1E2635] px-2.5 py-1.5 text-xs font-mono text-[#E6EDF7] placeholder-[#8B97AB] focus:outline-none focus:border-[#38BDF8]"
                  />
                  <input
                    required
                    value={service.name}
                    onChange={(e) => updateService(index, { name: e.target.value })}
                    placeholder="service name"
                    className="rounded bg-[#0B0E14] border border-[#1E2635] px-2.5 py-1.5 text-xs text-[#E6EDF7] placeholder-[#8B97AB] focus:outline-none focus:border-[#38BDF8]"
                  />
                  <input
                    value={service.base_url || ''}
                    onChange={(e) => updateService(index, { base_url: e.target.value })}
                    placeholder="https://service.example.com"
                    className="rounded bg-[#0B0E14] border border-[#1E2635] px-2.5 py-1.5 text-xs font-mono text-[#E6EDF7] placeholder-[#8B97AB] focus:outline-none focus:border-[#38BDF8]"
                  />
                  <input
                    value={service.health_url || ''}
                    onChange={(e) => updateService(index, { health_url: e.target.value })}
                    placeholder="/health"
                    className="rounded bg-[#0B0E14] border border-[#1E2635] px-2.5 py-1.5 text-xs font-mono text-[#E6EDF7] placeholder-[#8B97AB] focus:outline-none focus:border-[#38BDF8]"
                  />
                  <input
                    value={service.environment || ''}
                    onChange={(e) => updateService(index, { environment: e.target.value })}
                    placeholder="environment (e.g. production)"
                    className="rounded bg-[#0B0E14] border border-[#1E2635] px-2.5 py-1.5 text-xs text-[#E6EDF7] placeholder-[#8B97AB] focus:outline-none focus:border-[#38BDF8]"
                  />
                  <input
                    value={service.provider || ''}
                    onChange={(e) => updateService(index, { provider: e.target.value })}
                    placeholder="provider / region"
                    className="rounded bg-[#0B0E14] border border-[#1E2635] px-2.5 py-1.5 text-xs text-[#E6EDF7] placeholder-[#8B97AB] focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>
              ))}

            {!topologyYaml.trim() && (
              <button
                type="button"
                onClick={() => setServices([...services, emptyService()])}
                className="text-xs font-semibold text-[#38BDF8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded px-1"
              >
                + Add service
              </button>
            )}

            <label className="flex items-center gap-2 rounded border border-dashed border-[#38BDF8]/50 bg-[#121722] p-3 text-xs text-[#E6EDF7] cursor-pointer hover:bg-[#181F2E] transition-colors">
              <FileUp className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span>
                Load topology YAML — services, URLs, dependencies, health paths, environment, region and permissions will be filled automatically
              </span>
              <input
                type="file"
                accept=".yaml,.yml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setYamlFileName(file.name);
                  const reader = new FileReader();
                  reader.onload = () => setTopologyYaml(String(reader.result || ''));
                  reader.readAsText(file);
                }}
              />
            </label>

            {yamlFileName && (
              <div className="text-xs font-mono text-[#8B97AB]">Loaded: {yamlFileName}</div>
            )}

            <textarea
              value={topologyYaml}
              onChange={(e) => setTopologyYaml(e.target.value)}
              placeholder="Or paste topology.yaml here"
              className="w-full h-28 rounded bg-[#121722] border border-[#1E2635] p-3 text-[#E6EDF7] placeholder-[#8B97AB] font-mono text-xs focus:outline-none focus:border-[#38BDF8]"
            />

            <button
              type="submit"
              className="rounded bg-[#38BDF8] hover:bg-[#7DD3FC] px-4 py-2 text-xs font-semibold text-[#0B0E14] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              Register application
            </button>
          </form>

          {message && (
            <div className="rounded border border-[#F59E0B]/50 bg-[#F59E0B]/10 p-3 text-xs text-[#F59E0B]">
              {message}
            </div>
          )}

          {apiKey && (
            <div className="rounded border border-[#22C55E]/50 bg-[#22C55E]/10 p-3 text-xs">
              <div className="text-[#22C55E] font-semibold mb-1.5">
                Copy this key now; it is shown once.
              </div>
              <code className="break-all font-mono text-[#E6EDF7]">{apiKey}</code>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const Snippet: React.FC<{
  title: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}> = ({ title, value, copied, onCopy }) => (
  <section className="bg-[#121722] border border-[#1E2635] rounded p-4">
    <div className="flex justify-between items-center mb-2">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7]">{title}</h2>
      <button
        type="button"
        onClick={onCopy}
        className="flex items-center gap-1 text-xs text-[#8B97AB] hover:text-[#38BDF8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded px-1.5 py-0.5"
        title="Copy"
      >
        {copied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
    <pre className="text-xs font-mono text-[#8B97AB] whitespace-pre-wrap overflow-x-auto bg-[#0B0E14] border border-[#1E2635] rounded p-3">
      {value}
    </pre>
  </section>
);
