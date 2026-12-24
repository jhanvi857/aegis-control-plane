import { BookOpen, Layers, Network, Rocket } from 'lucide-react';
import { Callout } from '../../components/Callout';
import { CodeBlock } from '../../components/CodeBlock';
import { DataTable } from '../../components/DataTable';
import {
  ArchitectureWireframe,
  DevZeroCard,
  GraphWireframe,
  PipelineWireframe,
  QuickstartWireframe,
} from '../../components/DevZeroCard';
import { H2, IC } from '../../components/DocTypography';
import { PipelineDiagram } from '../../components/FlowDiagram';
import { Tabs } from '../../components/Tabs';
import type { DocPage } from '../../types/docs';

export const gettingStartedPages: DocPage[] = [
  {
    id: 'introduction',
    slug: '',
    title: 'Introduction',
    description:
      'Isolate root causes, map service dependencies, and execute policy-gated recovery across your microservice mesh.',
    sectionId: 'getting-started',
    badge: 'Recommended',
    headings: [],
    searchText:
      'what is aegis introduction resilience control plane opentelemetry prometheus directed dependency graph rca recovery verification',
    render: (navigate) => (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
        <DevZeroCard
          title="Quickstart"
          description="Launch the Aegis control plane with Docker Compose or GHCR and see your first live telemetry in minutes."
          tint="purple"
          icon={<Rocket className="w-4 h-4" />}
          illustration={<QuickstartWireframe />}
          onClick={() => navigate('quickstart')}
        />
        <DevZeroCard
          title="What is Aegis?"
          description="The resilience control plane, its Go & Python services, and how they work together to isolate root causes."
          tint="blue"
          icon={<BookOpen className="w-4 h-4" />}
          illustration={<ArchitectureWireframe />}
          onClick={() => navigate('architecture')}
        />
        <DevZeroCard
          title="How It Works"
          description="Telemetry ingestion, anomaly detection, Tarjan SCC ordering, and the policy-gated recovery pipeline."
          tint="indigo"
          icon={<Layers className="w-4 h-4" />}
          illustration={<PipelineWireframe />}
          onClick={() => navigate('detection-and-diagnosis')}
        />
        <DevZeroCard
          title="Key Concepts"
          description="OpenTelemetry identity, Action Contract v1, RBAC approval gates, and core building blocks of the platform."
          tint="teal"
          icon={<Network className="w-4 h-4" />}
          illustration={<GraphWireframe />}
          onClick={() => navigate('connect-your-app')}
        />
      </div>
    ),
  },
  {
    id: 'architecture',
    slug: 'architecture',
    title: 'Architecture',
    description:
      'Service inventory, inter-process communication, data flow, and repository layout of the Aegis control plane.',
    sectionId: 'getting-started',
    headings: [
      { id: 'what-is-aegis', title: 'What is Aegis?', level: 2 },
      { id: 'runtime-data-flow', title: 'Runtime Data Flow', level: 2 },
      { id: 'core-services', title: 'Core & Optional Services', level: 2 },
      { id: 'repository-layout', title: 'Repository Layout', level: 2 },
    ],
    searchText:
      'architecture api-gateway python-ml recovery-engine frontend postgres chaos-engine telemetry-agent kafka redis grpc 50051 4318 8000 8092',
    render: () => (
      <>
        <H2 id="what-is-aegis">What is Aegis?</H2>
        <p>
          <strong>Aegis</strong> is an application-agnostic resilience control plane for
          distributed microservice meshes. It ingests standard <strong>OpenTelemetry (OTLP)</strong>{' '}
          and <strong>Prometheus</strong> signals, discovers your runtime dependency graph, detects
          service-level anomalies using configurable thresholds and rolling statistical baselines,
          ranks root-cause candidates with explainable evidence, and executes policy-gated recovery
          actions with post-action telemetry verification.
        </p>

        <H2 id="runtime-data-flow">Runtime Data Flow</H2>
        <p>
          Aegis decouples high-throughput telemetry intake and authorization (Go) from statistical
          anomaly detection and graph analysis (Python), and isolates action execution into a
          dedicated policy-gated service (<IC>recovery-engine</IC>).
        </p>

        <PipelineDiagram
          steps={[
            { title: 'Client Apps', subtitle: 'OTLP /metrics', accent: 'blue' },
            { title: 'api-gateway (Go)', subtitle: ':8000 REST / :4318 OTLP', accent: 'blue' },
            { title: 'python-ml (Python)', subtitle: ':50051 gRPC', accent: 'violet' },
            { title: 'recovery-engine (Go)', subtitle: ':8092 HTTP', accent: 'amber' },
            { title: 'Executors', subtitle: 'Docker / Webhook', accent: 'emerald' },
          ]}
          caption="Core control-plane communication path (PostgreSQL persists auth, sessions, API keys, and audit logs)"
        />

        <ol className="list-decimal pl-5 space-y-2">
          <li>
            <strong>Ingestion:</strong> Applications push OTLP/HTTP protobuf payloads to{' '}
            <IC>:4318</IC> (<IC>/v1/traces</IC>, <IC>/v1/metrics</IC>, <IC>/v1/logs</IC>) or expose
            Prometheus <IC>/metrics</IC> scraped by <IC>api-gateway</IC>.
          </li>
          <li>
            <strong>Prediction &amp; Planning:</strong> <IC>api-gateway</IC> sends a gRPC{' '}
            <IC>PredictRequest</IC> to <IC>python-ml</IC> (<IC>:50051</IC>), which returns anomaly
            scores, RCA candidate rankings, BFS blast radius, and a dependency-ordered recovery plan.
          </li>
          <li>
            <strong>Policy &amp; Execution:</strong> Plans are forwarded to <IC>recovery-engine</IC>{' '}
            (<IC>:8092</IC>), which enforces risk-tier approval gates before dispatching to the
            Docker adapter or signed customer webhooks.
          </li>
          <li>
            <strong>Verification &amp; Audit:</strong> <IC>api-gateway</IC> monitors fresh incoming
            telemetry for 30 seconds to verify recovery and records all state transitions in{' '}
            <IC>postgres</IC> (<IC>audit_logs</IC>).
          </li>
        </ol>

        <H2 id="core-services">Core &amp; Optional Services</H2>
        <DataTable
          headers={['Service', 'Language', 'Port(s)', 'Profile', 'Role']}
          rows={[
            [
              <IC>api-gateway</IC>,
              'Go',
              '8000 (REST), 4318 (OTLP)',
              'Core',
              'OTLP intake, Prometheus scraper, service registry, topology state, RBAC auth, SSRF proxy, recovery coordination.',
            ],
            [
              <IC>python-ml</IC>,
              'Python',
              '50051 (gRPC)',
              'Core',
              'Baseline & statistical anomaly detection, RCA ranking, BFS/DFS, Tarjan SCC, Kahn topological ordering, plan builder.',
            ],
            [
              <IC>recovery-engine</IC>,
              'Go',
              '8092 (HTTP)',
              'Core',
              'Approval gating, action capability validation, Docker/K8s adapter & signed webhook dispatch.',
            ],
            [
              <IC>frontend</IC>,
              'TypeScript / React',
              '5173 (Dev) / 80 (Container)',
              'Core',
              'Operator dashboard for topology exploration, active incidents, telemetry drill-down, and manual approvals.',
            ],
            [
              <IC>postgres</IC>,
              'PostgreSQL 16',
              '5432',
              'Core',
              'Persistence for users, Argon2id credentials, revocable sessions, SHA-256 API keys, and append-only audit logs.',
            ],
            [
              <IC>chaos-engine</IC>,
              'Go',
              '8091 (HTTP)',
              'Optional',
              'Synthetic fault injection harness (CPU stress, latency, packet loss, kill) for resilience testing.',
            ],
            [
              <IC>telemetry-agent</IC>,
              'Go',
              '8090 (HTTP)',
              'Full',
              'High-throughput collector bridging telemetry streams to Kafka.',
            ],
            [
              <IC>kafka / zookeeper / redis</IC>,
              'JVM / C',
              '9092, 2181, 6379',
              'Full',
              'Distributed event bus and in-memory coordination cache for full-profile deployments.',
            ],
          ]}
        />

        <Callout variant="note" title="Cross-Language Contracts">
          All gRPC and shared data contracts between Go and Python live in <IC>proto/</IC>. Any
          contract edits must be made there first and regenerated with <IC>scripts/gen_proto.sh</IC>{' '}
          or <IC>scripts/gen_proto.ps1</IC>.
        </Callout>

        <H2 id="repository-layout">Repository Layout</H2>
        <CodeBlock
          language="text"
          filename="Aegis/"
          code={`configs/       # Topology definitions, metric_mapping.yaml, detection_rules.example.yaml
dataset/       # RCAEval benchmark captures and preparation scripts
docs/          # Technical specs (ACTION_CONTRACT.md, security.md, recovery-policy.md)
examples/      # Runnable fixtures (mini-mesh/, shopkart/)
frontend/      # React + Vite operator dashboard
go-services/   # Go backend (api-gateway, recovery-engine, chaos-engine, adapters)
proto/         # Protocol Buffer definitions for telemetry, graphs, prediction, recovery
python-ml/     # Python intelligence engine (detection, graph, decision_engine, planner)
scripts/       # Proto generation, conformance.py, load tests, dataset seeding
tests/         # Automated Go, Python, and frontend test suites`}
        />
      </>
    ),
  },
  {
    id: 'quickstart',
    slug: 'quickstart',
    title: 'Docker Quickstart',
    description:
      'Run the Aegis core control plane locally using Docker Compose or pre-built GitHub Container Registry (GHCR) images.',
    sectionId: 'getting-started',
    headings: [
      { id: 'env-setup', title: '1. Configure Environment', level: 2 },
      { id: 'start-stack', title: '2. Start the Core Stack', level: 2 },
      { id: 'verify-endpoints', title: '3. Verify Endpoints & Login', level: 2 },
      { id: 'run-tests', title: '4. Run Automated Tests', level: 2 },
    ],
    searchText:
      'quickstart docker compose ghcr .env.example postgres_password bootstrap admin 5173 8000 4318 recovery-docker.yml',
    render: () => (
      <>
        <H2 id="env-setup">1. Configure Environment</H2>
        <p>
          Copy <IC>.env.example</IC> to <IC>.env</IC> and set strong credentials for PostgreSQL,
          the recovery token, and the bootstrap administrator account:
        </p>
        <CodeBlock
          language="bash"
          filename=".env"
          code={`cp .env.example .env

# Required security settings in .env
POSTGRES_PASSWORD="SetAStrongDatabasePasswordHere!"
AEGIS_RECOVERY_TOKEN="replace_with_a_long_random_recovery_token"
AEGIS_BOOTSTRAP_ADMIN_EMAIL="admin@enterprise.io"
AEGIS_BOOTSTRAP_ADMIN_PASSWORD="SetAStrongAdminPasswordHere#2026!"`}
        />

        <H2 id="start-stack">2. Start the Core Stack</H2>
        <p>Choose between building from source or pulling pre-built GHCR images:</p>

        <Tabs
          items={[
            {
              id: 'build',
              label: 'Local Build (docker-compose.yml)',
              content: (
                <>
                  <CodeBlock
                    language="bash"
                    code={`# Start the core control plane (postgres, python-ml, recovery-engine, api-gateway, frontend)
docker compose --profile core up --build -d`}
                  />
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    To mount custom <IC>topology.yaml</IC> and <IC>metric_mapping.yaml</IC>, chain{' '}
                    <IC>-f docker-compose.config.yml</IC>.
                  </p>
                </>
              ),
            },
            {
              id: 'ghcr',
              label: 'Pre-built GHCR Images',
              content: (
                <>
                  <CodeBlock
                    language="bash"
                    code={`# Start using published ghcr.io/jhanvi857/aegis-control-plane images
docker compose -f docker-compose.ghcr.yml up -d

# Optional: mount local topology.yaml, metric_mapping.yaml, and detection_rules.yaml
docker compose -f docker-compose.ghcr.yml -f docker-compose.ghcr.config.yml up -d`}
                  />
                </>
              ),
            },
            {
              id: 'docker-exec',
              label: 'With Real Docker Executor',
              content: (
                <>
                  <CodeBlock
                    language="bash"
                    code={`docker compose -f docker-compose.yml -f docker-compose.recovery-docker.yml --profile core up --build -d`}
                  />
                  <Callout variant="danger" title="Docker Socket Risk">
                    <IC>docker-compose.recovery-docker.yml</IC> runs <IC>recovery-engine</IC> as
                    UID <IC>0:0</IC> and mounts <IC>/var/run/docker.sock</IC>. Only enable this when
                    root-level Docker host control is intended.
                  </Callout>
                </>
              ),
            },
          ]}
        />

        <H2 id="verify-endpoints">3. Verify Endpoints &amp; Login</H2>
        <DataTable
          headers={['Component', 'Default URL', 'Notes']}
          rows={[
            ['Web Dashboard', <IC>http://localhost:5173</IC>, 'Log in with AEGIS_BOOTSTRAP_ADMIN_EMAIL & password.'],
            ['API Gateway (REST)', <IC>http://localhost:8000</IC>, 'Liveness: /healthz, Readiness: /readyz.'],
            ['OTLP/HTTP Intake', <IC>http://localhost:4318</IC>, 'Bound to 127.0.0.1 by default.'],
            ['Python ML (gRPC)', <IC>localhost:50051</IC>, 'Internal gRPC scoring & graph service.'],
            ['Recovery Engine', <IC>http://localhost:8092</IC>, 'Health check: GET /health.'],
          ]}
        />

        <Callout variant="warning" title="Exposing OTLP Beyond Localhost">
          Published ports bind to <IC>127.0.0.1</IC> by default. If you set{' '}
          <IC>AEGIS_BIND_ADDR=0.0.0.0</IC> to accept telemetry from other machines, always set{' '}
          <IC>AEGIS_INGEST_TOKEN</IC> so OTLP requests require the <IC>x-aegis-token</IC> header.
        </Callout>

        <H2 id="run-tests">4. Run Automated Tests</H2>
        <CodeBlock
          language="bash"
          code={`# Go unit and integration tests
cd go-services && go test ./... -v

# Python unit, detection, and graph algorithm tests
python -m pytest tests/python-ml/ -q`}
        />
      </>
    ),
  },
  {
    id: 'connect-your-app',
    slug: 'connect-your-app',
    title: 'Connect Your App',
    description:
      'Stream OpenTelemetry or Prometheus telemetry from any language, implement the signed Action Contract v1, or test with built-in example meshes.',
    sectionId: 'getting-started',
    headings: [
      { id: 'telemetry-ingestion', title: 'Telemetry Ingestion (OTLP & Prometheus)', level: 2 },
      { id: 'networking-rules', title: 'Container & Host Networking', level: 2 },
      { id: 'action-contract', title: 'Implement Action Contract v1', level: 2 },
      { id: 'example-fixtures', title: 'Try Example Fixtures (ShopKart & Mini-Mesh)', level: 2 },
    ],
    searchText:
      'connect app otlp push prometheus pull 4318 scrape targets action contract hmac sha256 conformance shopkart mini-mesh',
    render: () => (
      <>
        <H2 id="telemetry-ingestion">Telemetry Ingestion (OTLP &amp; Prometheus)</H2>
        <p>
          Aegis discovers services automatically from incoming signals—no pre-registration is
          required. Choose OpenTelemetry push, Prometheus pull, or both.
        </p>

        <Tabs
          items={[
            {
              id: 'otlp',
              label: 'Option A: OpenTelemetry Push (:4318)',
              content: (
                <>
                  <p className="text-sm mb-3">
                    Configure any OTel SDK or auto-instrumentation agent to export{' '}
                    <IC>http/protobuf</IC> signals to <IC>http://&lt;aegis-host&gt;:4318</IC>:
                  </p>
                  <CodeBlock
                    language="bash"
                    code={`export OTEL_EXPORTER_OTLP_ENDPOINT="http://localhost:4318"
export OTEL_EXPORTER_OTLP_PROTOCOL="http/protobuf"
export OTEL_SERVICE_NAME="order-service"
export OTEL_TRACES_EXPORTER="otlp"
export OTEL_METRICS_EXPORTER="otlp"
export OTEL_LOGS_EXPORTER="otlp"
export OTEL_METRIC_EXPORT_INTERVAL="10000"
export OTEL_RESOURCE_ATTRIBUTES="service.namespace=prod,deployment.environment=us-east"

# Required if AEGIS_INGEST_TOKEN is set on api-gateway:
export OTEL_EXPORTER_OTLP_HEADERS="x-aegis-token=<your-ingest-token>"`}
                  />
                  <ul className="list-disc pl-5 text-xs space-y-1.5 text-zinc-500 dark:text-zinc-400">
                    <li>
                      <strong>Java:</strong> <IC>java -javaagent:opentelemetry-javaagent.jar -jar app.jar</IC>
                    </li>
                    <li>
                      <strong>Node.js:</strong> <IC>opentelemetry-instrument node app.js</IC>
                    </li>
                    <li>
                      <strong>Python:</strong> <IC>opentelemetry-instrument python app.py</IC>
                    </li>
                    <li>
                      <strong>Go / .NET:</strong> Use the standard OTel OTLP/HTTP exporter SDKs.
                    </li>
                  </ul>
                </>
              ),
            },
            {
              id: 'prom',
              label: 'Option B: Prometheus Pull',
              content: (
                <>
                  <p className="text-sm mb-3">
                    Expose a standard <IC>/metrics</IC> endpoint and configure one or more
                    discovery sources in <IC>.env</IC> (scraped every{' '}
                    <IC>AEGIS_SCRAPE_INTERVAL_SEC</IC>, default <IC>2</IC>s):
                  </p>
                  <CodeBlock
                    language="bash"
                    code={`AEGIS_SCRAPE_TARGETS="order-service:8080/metrics,payment-service:8081/metrics"
AEGIS_SCRAPE_INTERVAL_SEC=2

# Or point to a YAML/JSON target file:
AEGIS_CONFIG_FILE=/etc/aegis/connect.yaml
# Or Prometheus file_sd / server / K8s annotations / Docker labels:
# AEGIS_SCRAPE_FILE_SD=./targets.yaml
# AEGIS_PROM_URL=http://prometheus:9090`}
                  />
                </>
              ),
            },
          ]}
        />

        <Callout variant="note" title="Signal Coverage Note">
          OTLP traces supply dependency edges (when parent/child spans in the same batch map to
          distinct services) and error-rate features. Latency percentiles, CPU, memory, DB wait,
          cache misses, and queue depth must be exported as metrics.
        </Callout>

        <H2 id="networking-rules">Container &amp; Host Networking</H2>
        <p>
          Place Aegis and your services on the same Docker Compose network and address services by
          container name (not <IC>localhost</IC>). To reach a host-running service from inside an
          Aegis container, use <IC>host.docker.internal</IC>. In Kubernetes, use service DNS or pod
          discovery annotations (<IC>prometheus.io/scrape=true</IC>, <IC>aegis.io/service</IC>).
        </p>

        <H2 id="action-contract">Implement Action Contract v1</H2>
        <p>
          To allow Aegis to execute application-level recovery actions (such as{' '}
          <IC>flush_cache</IC>, <IC>increase_pool</IC>, or <IC>circuit_break</IC>) via webhooks,
          expose <IC>POST &#123;base&#125;/aegis/actions/&#123;type&#125;</IC> and verify the
          HMAC-SHA256 signature:
        </p>
        <CodeBlock
          language="http"
          code={`POST /aegis/actions/circuit_break HTTP/1.1
Content-Type: application/json
X-Aegis-Timestamp: 1734600000
X-Aegis-Signature: sha256=<hmac_sha256(secret, "1734600000." + raw_body)>

{
  "action_id": "act-1734600000-orders",
  "target": "orders",
  "params": { "enabled": "true" },
  "dry_run": false
}`}
        />
        <p>
          Return <IC>200 OK</IC> with <IC>&#123;"status":"ok","details":"..."&#125;</IC>, or{' '}
          <IC>501 Not Implemented</IC> with <IC>&#123;"status":"unsupported"&#125;</IC> for
          unimplemented actions. Validate your implementation using the built-in conformance suite:
        </p>
        <CodeBlock
          language="bash"
          code={`make conformance APP=http://localhost:8082 AEGIS_ACTION_SECRET=your-secret CAPS=restart,circuit_break`}
        />

        <H2 id="example-fixtures">Try Example Fixtures (ShopKart &amp; Mini-Mesh)</H2>
        <p>
          Two runnable fixtures live in <IC>examples/</IC>: <IC>examples/mini-mesh/</IC> (3-service
          Go mesh) and <IC>examples/shopkart/</IC> (10-node e-commerce topology). Start Aegis with
          the ShopKart topology:
        </p>
        <CodeBlock
          language="bash"
          code={`AEGIS_TOPOLOGY_FILE=./examples/shopkart/shopkart_onboarding.yaml docker compose --profile core up --build -d`}
        />
      </>
    ),
  },
];
