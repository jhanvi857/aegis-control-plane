import { Callout } from '../../components/Callout';
import { CodeBlock } from '../../components/CodeBlock';
import { DataTable } from '../../components/DataTable';
import { H2, H3, IC } from '../../components/DocTypography';
import type { DocPage } from '../../types/docs';

export const referencePages: DocPage[] = [
  {
    id: 'api-reference',
    slug: 'api-reference',
    title: 'API Reference',
    description:
      'Complete REST, OTLP, and health endpoint reference for the Aegis API Gateway (:8000 / :4318), grouped by RBAC role.',
    sectionId: 'reference',
    headings: [
      { id: 'otlp-health', title: 'OTLP Intake & Health Probes', level: 2 },
      { id: 'auth-endpoints', title: 'Authentication & User Management', level: 2 },
      { id: 'telemetry-topology-predict', title: 'Telemetry, Topology & Prediction', level: 2 },
      { id: 'recovery-registry-chaos', title: 'Recovery, Registry & Chaos', level: 2 },
    ],
    searchText:
      'api reference endpoints /v1/traces /v1/metrics /v1/logs /api/auth/login /api/topology /api/predict /api/recovery/approve /api/registry /api/chaos',
    render: () => (
      <>
        <H2 id="otlp-health">OTLP Intake &amp; Health Probes</H2>
        <DataTable
          headers={['Method', 'Path', 'Auth / Role', 'Description']}
          rows={[
            ['GET', <IC>/healthz</IC>, 'Public', 'Gateway liveness probe.'],
            ['GET', <IC>/readyz</IC>, 'Public', 'Readiness probe verifying PostgreSQL connectivity.'],
            ['GET', <IC>/metrics</IC>, 'Public', 'Gateway self-instrumentation Prometheus metrics.'],
            ['POST', <IC>/v1/traces</IC>, 'OTLP Token*', 'OTLP/HTTP protobuf trace span ingestion (:4318 or :8000).'],
            ['POST', <IC>/v1/metrics</IC>, 'OTLP Token*', 'OTLP/HTTP protobuf metric ingestion.'],
            ['POST', <IC>/v1/logs</IC>, 'OTLP Token*', 'OTLP/HTTP protobuf log ingestion.'],
          ]}
        />
        <p className="text-xs text-zinc-500">
          *Requires <IC>x-aegis-token</IC> header when <IC>AEGIS_INGEST_TOKEN</IC> is configured.
        </p>

        <H2 id="auth-endpoints">Authentication &amp; User Management</H2>
        <DataTable
          headers={['Method', 'Path', 'Min Role', 'Description']}
          rows={[
            ['POST', <IC>/api/auth/login</IC>, 'Public', 'Authenticate with email & password (5-fail lockout).'],
            ['POST', <IC>/api/auth/signup</IC>, 'Public', 'Register user (always viewer after bootstrap admin).'],
            ['GET', <IC>/api/auth/me</IC>, 'Viewer', 'Return current authenticated user profile and role.'],
            ['POST', <IC>/api/auth/logout</IC>, 'Viewer', 'Revoke active session token in PostgreSQL.'],
            ['POST', <IC>/api/auth/change-password</IC>, 'Viewer', 'Update current user password.'],
            ['POST', <IC>/api/auth/revoke</IC>, 'Admin', 'Revoke a target session.'],
            ['GET / PUT', <IC>/api/users</IC>, 'Admin', 'List users or update role via PUT /api/users/{id}/role.'],
            ['GET / POST / DELETE', <IC>/api/keys</IC>, 'Admin', 'Manage scoped machine API keys (aegis_ak_...).'],
          ]}
        />

        <H2 id="telemetry-topology-predict">Telemetry, Topology &amp; Prediction</H2>
        <DataTable
          headers={['Method', 'Path', 'Min Role', 'Description']}
          rows={[
            ['GET', <IC>/api/topology</IC>, 'Viewer', 'Current dependency graph and node states.'],
            ['POST', <IC>/api/topology/select</IC>, 'Operator', 'Switch active topology configuration.'],
            ['GET', <IC>/api/telemetry/services</IC>, 'Viewer', 'List discovered services and latest metrics.'],
            ['GET', <IC>/api/telemetry/services/{'{id}'}</IC>, 'Viewer', 'Detailed metrics and status for one service.'],
            ['GET', <IC>/api/telemetry/alerts</IC>, 'Viewer', 'Active threshold/anomaly alerts.'],
            ['GET / POST', <IC>/api/predict</IC>, 'Viewer', 'Run or fetch ML anomaly & RCA prediction.'],
            ['GET', <IC>/api/prediction/latest</IC>, 'Viewer', 'Latest prediction snapshot and recovery plan.'],
            ['GET', <IC>/api/debug/decision-trace</IC>, 'Viewer', 'Explainable decision trace for latest diagnosis.'],
            ['GET', <IC>/api/debug/targets</IC>, 'Viewer', 'Active Prometheus scrape targets and status.'],
          ]}
        />

        <H2 id="recovery-registry-chaos">Recovery, Registry &amp; Chaos</H2>
        <DataTable
          headers={['Method', 'Path', 'Min Role', 'Description']}
          rows={[
            ['GET', <IC>/api/recovery/pending</IC>, 'Viewer', 'List recovery plans awaiting operator approval.'],
            ['GET', <IC>/api/recovery/history</IC>, 'Viewer', 'Historical recovery plans and verification outcomes.'],
            ['POST', <IC>/api/recovery/approve</IC>, 'Operator', 'Approve a pending MEDIUM/HIGH risk plan.'],
            ['POST', <IC>/api/recovery/reject</IC>, 'Operator', 'Reject a pending recovery plan.'],
            ['POST', <IC>/api/recovery/execute</IC>, 'Operator / Admin', 'Execute an approved plan (HIGH risk requires Admin).'],
            ['POST', <IC>/api/recovery/rollback/{'{id}'}</IC>, 'Operator', 'Trigger rollback for a recovery action.'],
            ['GET / POST', <IC>/api/registry/services</IC>, 'Viewer / Operator', 'Inspect or register services and edges (/api/registry/edges).'],
            ['POST', <IC>/api/registry/import</IC>, 'Operator', 'Import a topology YAML definition.'],
            ['GET', <IC>/api/audit-logs</IC>, 'Operator', 'Query append-only PostgreSQL audit logs.'],
            ['POST', <IC>/api/chaos/inject</IC>, 'Admin', 'Inject synthetic chaos fault into a target service.'],
          ]}
        />
      </>
    ),
  },
  {
    id: 'configuration-reference',
    slug: 'configuration-reference',
    title: 'Configuration Reference',
    description:
      'Formal schema reference for detection rules, metric mapping, topology nodes, and Action Contract v1 JSON payloads.',
    sectionId: 'reference',
    headings: [
      { id: 'detection-schema', title: 'Detection Rules Schema', level: 2 },
      { id: 'topology-schema', title: 'Topology Node Schema', level: 2 },
      { id: 'action-contract-schemas', title: 'Action Contract v1 Schemas', level: 2 },
    ],
    searchText:
      'configuration reference schema min_baseline_samples history_limit robust_z_threshold saturation action-request action-response',
    render: () => (
      <>
        <H2 id="detection-schema">Detection Rules Schema</H2>
        <DataTable
          headers={['Key', 'Type', 'Default', 'Description']}
          rows={[
            [<IC>min_baseline_samples</IC>, 'integer', <IC>8</IC>, 'Minimum samples before rolling IQR/median baseline activates.'],
            [<IC>history_limit</IC>, 'integer', <IC>120</IC>, 'Rolling window buffer size per service.'],
            [<IC>robust_z_threshold</IC>, 'float', <IC>4.0</IC>, 'Modified Z-score threshold for statistical anomaly detection.'],
            [<IC>saturation.windows</IC>, 'integer', <IC>3</IC>, 'Consecutive fresh windows required for deterministic saturation gate.'],
            [<IC>saturation.max_age_seconds</IC>, 'integer', <IC>30</IC>, 'Maximum telemetry age accepted by the saturation gate.'],
            [<IC>signals.&lt;name&gt;.threshold</IC>, 'float', '—', 'Static threshold value in the declared unit.'],
            [<IC>services.&lt;service.name&gt;.signals</IC>, 'map', '—', 'Per-service threshold overrides keyed by exact OTel service.name.'],
          ]}
        />

        <H2 id="topology-schema">Topology Node Schema</H2>
        <DataTable
          headers={['Field', 'Type', 'Description']}
          rows={[
            [<IC>id</IC>, 'string', 'Unique node identifier (matches service.name).'],
            [<IC>name</IC>, 'string', 'Human-readable display label.'],
            [<IC>type</IC>, 'string', 'Service role: gateway, service, worker, database, or cache.'],
            [<IC>host / port</IC>, 'string / int', 'Network-resolvable hostname and port.'],
            [<IC>health_endpoint / metrics_endpoint</IC>, 'string', 'Optional HTTP paths (e.g. /health, /metrics).'],
            [<IC>dependencies</IC>, 'string[]', 'Target node IDs this node calls (caller -> dependency).'],
            [<IC>metadata</IC>, 'map', 'Optional operational labels (e.g. tier, role).'],
          ]}
        />

        <H2 id="action-contract-schemas">Action Contract v1 Schemas</H2>
        <H3 id="action-request">Request (docs/schemas/action-request.schema.json)</H3>
        <CodeBlock
          language="json"
          code={`{
  "action_id": "act-1734600000-orders",
  "target": "orders",
  "params": { "replicas": "3" },
  "dry_run": false
}`}
        />
        <H3 id="action-response">Response (docs/schemas/action-response.schema.json)</H3>
        <CodeBlock
          language="json"
          code={`{
  "status": "ok",
  "details": "scaled orders to 3 replicas",
  "simulated": false
}`}
        />
        <p className="text-sm">
          Valid <IC>status</IC> values are <IC>"ok"</IC>, <IC>"unsupported"</IC>, or{' '}
          <IC>"failed"</IC>. Never return <IC>"ok"</IC> for a no-op; return HTTP <IC>501</IC> with{' '}
          <IC>"unsupported"</IC> instead.
        </p>
      </>
    ),
  },
  {
    id: 'limitations-and-future-work',
    slug: 'limitations-and-future-work',
    title: 'Limitations & Future Work',
    description:
      'Transparent scope boundaries, benchmark evaluation results, current operational limitations, and planned architectural roadmap.',
    sectionId: 'reference',
    headings: [
      { id: 'known-limitations', title: 'Known Limitations', level: 2 },
      { id: 'benchmark-scope', title: 'Benchmark & Evaluation Scope', level: 2 },
      { id: 'future-roadmap', title: 'Future Work & Roadmap', level: 2 },
    ],
    searchText:
      'limitations future work roadmap rolling baselines uncalibrated rca re1 ob ss tt re2-ob trace clickhouse victoriametrics kubernetes crd',
    render: () => (
      <>
        <H2 id="known-limitations">Known Limitations</H2>
        <ol className="list-decimal pl-5 space-y-2.5">
          <li>
            <strong>Process-Local Rolling Baselines:</strong> The Python detector stores rolling
            baseline statistics and metric windows in memory; state is lost on restart and not
            shared across replicas.
          </li>
          <li>
            <strong>Uncalibrated RCA Scores:</strong> Root-cause scores represent heuristic and
            statistical discrepancy rankings, not calibrated posterior failure probabilities.
          </li>
          <li>
            <strong>ML Trained on 3 Benchmark Systems:</strong> Optional Random Forest models were
            trained on <IC>RE1-OB</IC>, <IC>RE1-SS</IC>, and <IC>RE1-TT</IC>; generalization to
            unseen production applications is unverified.
          </li>
          <li>
            <strong>Adapter Scope:</strong> <IC>DockerAdapter</IC> executes real <IC>restart</IC>{' '}
            and <IC>scale</IC> only; other actions require Action Contract v1 webhooks.{' '}
            <IC>K8sAdapter</IC> returns <IC>unsupported</IC> until a Kubernetes client is
            configured.
          </li>
          <li>
            <strong>Single-Node In-Memory Telemetry:</strong> <IC>api-gateway</IC> buffers recent
            telemetry in bounded in-memory circular buffers without a durable time-series database.
          </li>
          <li>
            <strong>Trace RCA Ground Truth:</strong> Public <IC>RE2-OB</IC> trace payloads are
            absent from the local dataset, so trace-based RCA is implemented as supporting evidence
            in code but <strong>not validated</strong> against labeled ground truth.
          </li>
        </ol>

        <H2 id="benchmark-scope">Benchmark &amp; Evaluation Scope</H2>
        <p>
          In strict Leave-One-System-Out (LOSO) evaluation on RCAEval RE1 (375 cases, 634,886
          windows), <IC>ServiceDetector</IC> achieved F1 <IC>0.475 ± 0.284</IC> (Recall{' '}
          <IC>0.981 ± 0.010</IC>), while Random Forest achieved F1 <IC>0.401 ± 0.313</IC>, higher
          PR-AUC (<IC>0.466</IC> vs <IC>0.421</IC>), and higher RCA Top-1 (<IC>0.363</IC> vs{' '}
          <IC>0.149</IC>). Because Random Forest did not exceed the pre-registered{' '}
          <IC>0.759</IC> F1 threshold, <IC>ServiceDetector</IC> remains the guaranteed fallback
          engine.
        </p>

        <H2 id="future-roadmap">Future Work &amp; Roadmap</H2>
        <Callout variant="tip" title="Planned Enhancements">
          <ul className="list-disc pl-4 space-y-1">
            <li>Integrate a distributed time-series backend (ClickHouse or VictoriaMetrics) for long-term telemetry retention.</li>
            <li>Implement a Kubernetes CRD operator supporting real pod evictions, ingress traffic shifts, and HPA scaling.</li>
            <li>Persist Python rolling baseline checkpoints in Redis or PostgreSQL across restarts.</li>
            <li>Add formal causal discovery / invariant causal prediction for provable root-cause attribution.</li>
            <li>Evaluate trace-based RCA against full distributed trace benchmark corpora.</li>
          </ul>
        </Callout>
      </>
    ),
  },
];
