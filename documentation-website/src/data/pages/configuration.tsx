import { Callout } from '../../components/Callout';
import { CodeBlock } from '../../components/CodeBlock';
import { DataTable } from '../../components/DataTable';
import { H2, IC } from '../../components/DocTypography';
import type { DocPage } from '../../types/docs';

export const configurationPages: DocPage[] = [
  {
    id: 'topology-configuration',
    slug: 'topology-configuration',
    title: 'Topology & Metric Mapping',
    description:
      'Configure optional topology overrides, map Prometheus/OTel metric names to canonical Aegis signals, and tune detection limits.',
    sectionId: 'configuration',
    headings: [
      { id: 'topology-yaml', title: 'Topology Configuration (topology.yaml)', level: 2 },
      { id: 'metric-mapping', title: 'Metric Mapping (metric_mapping.yaml)', level: 2 },
      { id: 'detection-limits', title: 'Detection Limits & Saturation Gates', level: 2 },
    ],
    searchText:
      'topology configuration yaml nodes dependencies metric mapping cpu memory error_rate latency db_wait queue_depth detection_rules limits thresholds saturation',
    render: () => (
      <>
        <H2 id="topology-yaml">Topology Configuration (topology.yaml)</H2>
        <p>
          Aegis discovers services and <IC>caller -&gt; dependency</IC> edges dynamically from OTLP
          traces. An optional <IC>topology.yaml</IC> file lets you supply display names, tiers,
          health/metrics endpoints, or static dependency hints:
        </p>
        <CodeBlock
          language="yaml"
          filename="configs/topology.generic.yaml"
          code={`version: "1.0"
system_name: "aegis-playground"
description: "Generic microservice mesh"

nodes:
  - id: "edge-gateway"
    name: "Edge Gateway"
    type: "gateway"          # gateway | service | worker | database | cache
    host: "edge-gateway"
    port: 8080
    health_endpoint: "/health"
    metrics_endpoint: "/metrics"
    dependencies:
      - "checkout"
      - "catalog"
    metadata:
      tier: "edge"`}
        />
        <Callout variant="note" title="Cycle Tolerance">
          Cycles declared in <IC>dependencies</IC> are accepted. During recovery planning, Aegis
          identifies cyclic subgraphs via Tarjan&apos;s Strongly Connected Components (SCC)
          algorithm rather than silently breaking or flattening them.
        </Callout>

        <H2 id="metric-mapping">Metric Mapping (metric_mapping.yaml)</H2>
        <p>
          <IC>configs/metric_mapping.yaml</IC> maps exact incoming Prometheus or OTel metric names
          to Aegis&apos;s canonical signals. CPU and memory fractions in <IC>0..1</IC> are
          automatically converted to percentages (<IC>0..100</IC>); all other values pass through
          unchanged.
        </p>
        <CodeBlock
          language="yaml"
          filename="configs/metric_mapping.yaml"
          code={`metrics:
  cpu_usage_percent: cpu
  process.cpu.utilization: cpu
  memory_usage_percent: memory
  process.memory.utilization: memory
  http.server.error_rate: error_rate
  requests_per_second: rps
  p95_latency_ms: latency
  p99_latency_ms: latency
  db_connection_wait_ms: db_wait
  queue_depth: queue_depth
  cache_miss_rate: cache_miss_rate
  packet_loss_rate: packet_loss_rate`}
        />
        <Callout variant="warning" title="No Implicit Rate Conversion">
          Raw monotonic counters and HTTP status codes are never implicitly converted into rates or
          ratios. Export pre-computed rates/percentiles or configure recording rules in Prometheus
          so units match your detector thresholds.
        </Callout>

        <H2 id="detection-limits">Detection Limits &amp; Saturation Gates</H2>
        <p>
          Thresholds, rolling baseline parameters, and deterministic saturation gates are configured
          in <IC>configs/detection_rules.example.yaml</IC> (mounted via{' '}
          <IC>AEGIS_DETECTION_CONFIG</IC>). You can also define per-service overrides keyed by the
          exact OpenTelemetry <IC>service.name</IC>.
        </p>
        <CodeBlock
          language="yaml"
          filename="configs/detection_rules.example.yaml"
          code={`min_baseline_samples: 8
history_limit: 120
robust_z_threshold: 4.0

saturation:
  windows: 3
  max_age_seconds: 30
  defaults:
    slo_ms: 500
    cpu_limit: 85
    error_limit: 0.05
    queue_limit: 10

signals:
  cpu_usage:             { threshold: 85.0,   direction: high, unit: percent }
  memory_usage:          { threshold: 90.0,   direction: high, unit: percent }
  p95_latency_ms:        { threshold: 300.0,  direction: high, unit: ms }
  p99_latency_ms:        { threshold: 1000.0, direction: high, unit: ms }
  error_rate:            { threshold: 0.05,   direction: high, unit: ratio }
  queue_depth:           { threshold: 10,     direction: high, unit: items }
  db_connection_wait_ms: { threshold: 200.0,  direction: high, unit: ms }
  cache_miss_rate:       { threshold: 0.70,   direction: high, unit: ratio }
  packet_loss_rate:      { threshold: 0.15,   direction: high, unit: ratio }`}
        />
      </>
    ),
  },
  {
    id: 'environment-variables',
    slug: 'environment-variables',
    title: 'Environment Variables',
    description:
      'Essential environment variables for networking, PostgreSQL persistence, ingestion security, and recovery execution.',
    sectionId: 'configuration',
    headings: [
      { id: 'network-ports', title: 'Network & Bindings', level: 2 },
      { id: 'security-auth', title: 'Security & Tokens', level: 2 },
      { id: 'database-infra', title: 'Database & Infrastructure', level: 2 },
      { id: 'ml-recovery-flags', title: 'ML & Recovery Flags', level: 2 },
    ],
    searchText:
      'environment variables .env API_GATEWAY_PORT AEGIS_OTLP_HTTP_PORT AEGIS_INGEST_TOKEN AEGIS_RECOVERY_TOKEN AEGIS_BOOTSTRAP_ADMIN_EMAIL DATABASE_URL AEGIS_ENGINE AEGIS_ENABLE_DOCKER_EXECUTOR',
    render: () => (
      <>
        <H2 id="network-ports">Network &amp; Bindings</H2>
        <DataTable
          headers={['Variable', 'Default', 'Description']}
          rows={[
            [<IC>AEGIS_BIND_ADDR</IC>, <IC>127.0.0.1</IC>, 'Host bind address for published Compose ports.'],
            [<IC>API_GATEWAY_PORT</IC>, <IC>8000</IC>, 'HTTP port for REST API and dashboard backend.'],
            [<IC>AEGIS_OTLP_HTTP_PORT</IC>, <IC>4318</IC>, 'OTLP/HTTP protobuf ingestion port.'],
            [<IC>GRPC_ML_PORT</IC>, <IC>50051</IC>, 'gRPC port for the Python intelligence engine.'],
            [<IC>AEGIS_FRONTEND_PORT</IC>, <IC>5173</IC>, 'Host port mapped to the frontend UI container.'],
          ]}
        />

        <H2 id="security-auth">Security &amp; Tokens</H2>
        <DataTable
          headers={['Variable', 'Required', 'Description']}
          rows={[
            [
              <IC>AEGIS_BOOTSTRAP_ADMIN_EMAIL</IC>,
              'Yes',
              'Email address granted the initial admin role on first registration.',
            ],
            [
              <IC>AEGIS_BOOTSTRAP_ADMIN_PASSWORD</IC>,
              'Yes',
              'Initial password for the bootstrap admin account.',
            ],
            [
              <IC>AEGIS_RECOVERY_TOKEN</IC>,
              'Yes',
              'Shared bearer secret authenticating api-gateway -> recovery-engine calls.',
            ],
            [
              <IC>AEGIS_INGEST_TOKEN</IC>,
              'Recommended',
              'When set, OTLP endpoints require x-aegis-token: <token>.',
            ],
            [
              <IC>AEGIS_AUTH_SECRET</IC>,
              'Optional',
              'Signing secret for session/auth tokens.',
            ],
          ]}
        />

        <H2 id="database-infra">Database &amp; Infrastructure</H2>
        <DataTable
          headers={['Variable', 'Default / Example', 'Description']}
          rows={[
            [
              <><IC>POSTGRES_USER</IC> / <IC>POSTGRES_DB</IC></>,
              <><IC>aegis</IC> / <IC>aegis_db</IC></>,
              'PostgreSQL database user and database name.',
            ],
            [
              <IC>POSTGRES_PASSWORD</IC>,
              '— (required)',
              'PostgreSQL password used by Compose healthchecks and DATABASE_URL.',
            ],
            [
              <IC>DATABASE_URL</IC>,
              <IC>postgres://aegis:...@postgres:5432/aegis_db?sslmode=disable</IC>,
              'Full DSN passed to api-gateway.',
            ],
          ]}
        />

        <H2 id="ml-recovery-flags">ML &amp; Recovery Flags</H2>
        <DataTable
          headers={['Variable', 'Default', 'Description']}
          rows={[
            [
              <IC>AEGIS_ENGINE</IC>,
              <IC>baseline</IC>,
              'Detection engine mode (baseline uses ServiceDetector + optional Random Forest when feature coverage is met).',
            ],
            [
              <IC>AEGIS_DETECTION_CONFIG</IC>,
              <IC>/app/configs/detection_rules.example.yaml</IC>,
              'Path to detection thresholds and saturation rules inside python-ml.',
            ],
            [
              <IC>AEGIS_ENABLE_DOCKER_EXECUTOR</IC>,
              <IC>false</IC>,
              'Enables real docker restart/scale execution when /var/run/docker.sock is mounted.',
            ],
            [
              <IC>AEGIS_SIMULATE</IC>,
              <IC>false</IC>,
              'When true, unsupported orchestrator actions simulate execution and mark results simulated: true.',
            ],
            [
              <IC>AEGIS_SCRAPE_INTERVAL_SEC</IC>,
              <IC>2</IC>,
              'Prometheus pull interval in seconds; telemetry older than 2x this interval is stale.',
            ],
          ]}
        />
      </>
    ),
  },
];
