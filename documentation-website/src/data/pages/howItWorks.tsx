import { Callout } from '../../components/Callout';
import { DataTable } from '../../components/DataTable';
import { H2, IC } from '../../components/DocTypography';
import { PipelineDiagram } from '../../components/FlowDiagram';
import type { DocPage } from '../../types/docs';

export const howItWorksPages: DocPage[] = [
  {
    id: 'detection-and-diagnosis',
    slug: 'detection-and-diagnosis',
    title: 'Detection & Diagnosis',
    description:
      'How Aegis handles missing telemetry, detects anomalies, gates incidents, ranks root-cause candidates, and orders recovery with Tarjan SCC and Kahn.',
    sectionId: 'how-it-works',
    headings: [
      { id: 'freshness-missing-data', title: 'Missing Data & Freshness Semantics', level: 2 },
      { id: 'anomaly-incident-gate', title: 'Anomaly Detection & Incident Gate', level: 2 },
      { id: 'rca-blast-radius', title: 'RCA Ranking & BFS Blast Radius', level: 2 },
      { id: 'tarjan-kahn', title: 'Tarjan SCC & Kahn Recovery Ordering', level: 2 },
    ],
    searchText:
      'detection diagnosis missing data unknown offline stale baseline anomaly incident gate rca ranking bfs blast radius tarjan scc kahn topological sort blocked_topology',
    render: () => (
      <>
        <PipelineDiagram
          steps={[
            { title: 'Freshness Gate', subtitle: '<= 2x interval', accent: 'blue' },
            { title: 'Baseline Detector', subtitle: 'Rules + Median/IQR', accent: 'violet' },
            { title: 'Incident Gate', subtitle: 'Prob >= 50 & >= 2 wins', accent: 'amber' },
            { title: 'RCA + BFS + SCC', subtitle: 'Evidence & Ordering', accent: 'emerald' },
          ]}
          caption="Deterministic detection and diagnosis stages"
        />

        <H2 id="freshness-missing-data">Missing Data &amp; Freshness Semantics</H2>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong>Failed Scrapes Never Become Zero:</strong> If a Prometheus scrape fails, the
            service status becomes <IC>unknown</IC>. Absent metrics remain <IC>null</IC>/missing.
          </li>
          <li>
            <strong>Offline vs. Unknown:</strong> An explicit Prometheus <IC>up&#123;...&#125; 0</IC>{' '}
            marks the service <IC>offline</IC>. A registered service with no fresh signal is{' '}
            <IC>unknown</IC>—never assumed healthy.
          </li>
          <li>
            <strong>Freshness Gate:</strong> Telemetry older than{' '}
            <IC>2 * AEGIS_SCRAPE_INTERVAL_SEC</IC> is marked stale and excluded from live scoring.
            Services past <IC>SERVICE_TTL</IC> and unobserved edges past <IC>EDGE_TTL</IC> expire
            automatically.
          </li>
        </ul>

        <H2 id="anomaly-incident-gate">Anomaly Detection &amp; Incident Gate</H2>
        <p>
          Telemetry windows are scored against static thresholds and rolling robust statistical
          baselines (median and IQR, with cold-start windows falling back to explicit threshold
          rules). When sufficient feature coverage is met, the optional Random Forest model runs
          alongside <IC>ServiceDetector</IC> as fallback.
        </p>
        <p>
          To prevent alert storms from single-sample spikes, an incident opens only when all three
          conditions hold:
        </p>
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>
            Failure probability meets or exceeds <IC>AEGIS_INCIDENT_MIN_PROB</IC> (default{' '}
            <IC>50.0</IC>).
          </li>
          <li>Telemetry is verified fresh within the staleness window.</li>
          <li>
            Breaches persist across at least <IC>AEGIS_INCIDENT_MIN_WINDOWS</IC> consecutive
            evaluations (default <IC>2</IC>).
          </li>
        </ol>

        <H2 id="rca-blast-radius">RCA Ranking &amp; BFS Blast Radius</H2>
        <p>
          Once an incident is active, Aegis ranks root-cause candidates using earliest anomaly onset
          timestamps, metric deviation magnitude, and direct trace/log error references. Every
          ranking includes an explicit uncertainty disclosure—topology reachability alone is never
          treated as causal proof.
        </p>
        <p>
          To estimate potential impact, Aegis runs Breadth-First Search (BFS) across directed{' '}
          <IC>caller -&gt; dependency</IC> edges. BFS reports <strong>potential blast radius only</strong>{' '}
          (which upstream callers might degrade), not confirmed failures.
        </p>

        <H2 id="tarjan-kahn">Tarjan SCC &amp; Kahn Recovery Ordering</H2>
        <p>
          Recovery must heal dependencies before callers:
        </p>
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>The affected subgraph is extracted and reversed (<IC>dependency -&gt; caller</IC>).</li>
          <li>
            <strong>Tarjan&apos;s SCC</strong> identifies any strongly connected components (cyclic
            dependency groups or self-loops).
          </li>
          <li>The graph is condensed into a DAG of SCC super-nodes.</li>
          <li>
            <strong>Kahn&apos;s Algorithm</strong> computes the topological recovery order on the
            condensed DAG.
          </li>
        </ol>

        <Callout variant="warning" title="blocked_topology for Cycles">
          If an affected subgraph contains a cycle (an SCC with multiple nodes or a self-loop),
          sequential recovery order is mathematically undefined. Aegis halts sequential plan
          generation, sets plan status to <IC>blocked_topology</IC>, isolates the cyclic group,
          assigns <IC>HIGH</IC> risk, and requires manual operator intervention.
        </Callout>
      </>
    ),
  },
  {
    id: 'recovery-and-safety',
    slug: 'recovery-and-safety',
    title: 'Recovery & Safety',
    description:
      'Rulebook fault-to-action mapping, risk-tier approval gates, 4-state verification lifecycle, executor capabilities, Docker socket risks, and RBAC/SSRF controls.',
    sectionId: 'how-it-works',
    headings: [
      { id: 'rulebook-risk', title: 'Rulebook & Risk Assessment', level: 2 },
      { id: 'approval-4-states', title: 'Approval Gate & 4 Plan States', level: 2 },
      { id: 'executors-docker-risks', title: 'Recovery Executors & Docker Risks', level: 2 },
      { id: 'security-controls', title: 'Security & Hardening Controls', level: 2 },
    ],
    searchText:
      'recovery safety rulebook approval gate low medium high 4 states recommended approved attempted verified docker executor socket risk webhook rbac argon2id ssrf idempotency dry-run',
    render: () => (
      <>
        <H2 id="rulebook-risk">Rulebook &amp; Risk Assessment</H2>
        <p>
          The rulebook maps diagnosed fault families to recovery actions and constrains targets to{' '}
          <IC>&#123;root_cause&#125; ∪ &#123;direct dependencies/callers&#125;</IC>. Only{' '}
          <IC>LOW</IC> risk actions are eligible for auto-approval.
        </p>
        <DataTable
          headers={['Fault Family', 'Recommended Action', 'Risk Level', 'Approval Required']}
          rows={[
            [<IC>crash / kill_service</IC>, <IC>restart</IC>, 'HIGH', 'Yes (Operator/Admin)'],
            [<IC>memory_leak</IC>, <IC>restart</IC>, 'HIGH', 'Yes (Operator/Admin)'],
            [<IC>cpu_stress / mq_lag / thread_exhaustion</IC>, <IC>scale</IC>, 'LOW', 'No (Auto-approved)'],
            [<IC>db_contention / slow_query</IC>, <IC>increase_pool</IC>, 'LOW', 'No (Auto-approved)'],
            [<IC>db_contention (escalation)</IC>, <IC>kill_blocking_query</IC>, 'MEDIUM', 'Yes (Operator/Admin)'],
            [<IC>cache_down</IC>, <IC>flush_cache</IC>, 'LOW', 'No (Auto-approved)'],
            [<IC>cache_down (escalation)</IC>, <IC>failover</IC>, 'MEDIUM', 'Yes (Operator/Admin)'],
            [<IC>latency / packet_loss</IC>, <IC>reroute_traffic</IC>, 'MEDIUM', 'Yes (Operator/Admin)'],
            [<IC>latency (escalation)</IC>, <IC>circuit_break</IC>, 'HIGH', 'Yes (Admin)'],
          ]}
        />

        <H2 id="approval-4-states">Approval Gate &amp; 4 Plan States</H2>
        <PipelineDiagram
          steps={[
            { title: '1. recommended', subtitle: 'Evidence-based plan', accent: 'blue' },
            { title: '2. approved', subtitle: 'LOW auto / Manual gate', accent: 'violet' },
            { title: '3. attempted', subtitle: 'Dispatched to executor', accent: 'amber' },
            { title: '4. verified', subtitle: '30s fresh telemetry check', accent: 'emerald' },
          ]}
          caption="A dispatched action is never marked Verified without fresh post-action health evidence"
        />
        <p>
          If post-action telemetry within the 30-second verification window is missing or still
          breaching thresholds, the plan remains <IC>Unverified</IC>.
        </p>

        <H2 id="executors-docker-risks">Recovery Executors &amp; Docker Risks</H2>
        <DataTable
          headers={['Executor', 'Actions', 'Status', 'Behavior']}
          rows={[
            ['Docker Adapter', <IC>restart</IC>, 'Real', 'Runs docker restart <container> via local Docker CLI.'],
            ['Docker Adapter', <IC>scale</IC>, 'Real', 'Runs docker compose up -d --scale <service>=<replicas> --no-recreate.'],
            [
              'Docker Adapter',
              'reroute_traffic, flush_cache, increase_pool, kill_blocking_query, failover, circuit_break',
              'Unsupported',
              'Returns ErrUnsupportedAction unless AEGIS_SIMULATE=true (marked simulated).',
            ],
            [
              'Kubernetes Adapter',
              'restart, scale',
              'Unsupported',
              'Returns ErrUnsupportedAction unless AEGIS_SIMULATE=true.',
            ],
            [
              'Webhook Executor',
              'All 8 canonical Action Contract v1 types',
              'Real',
              'Signed HMAC-SHA256 POST {base}/aegis/actions/{type} with retries & timeouts.',
            ],
          ]}
        />

        <Callout variant="danger" title="Docker Executor Host Privilege Risk">
          Enabling the Docker executor via <IC>docker-compose.recovery-docker.yml</IC> runs{' '}
          <IC>recovery-engine</IC> as <IC>UID 0:0</IC> and mounts{' '}
          <IC>/var/run/docker.sock</IC>. Access to the Docker socket grants root-equivalent control
          over the Docker host. Enable it only in isolated or intentionally authorized environments,
          and prefer signed Action Contract webhooks for application-level remediation.
        </Callout>

        <H2 id="security-controls">Security &amp; Hardening Controls</H2>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong>3-Tier RBAC:</strong> <IC>Viewer</IC> (read-only), <IC>Operator</IC> (approve
            plans, execute low/medium risk, manage registry), and <IC>Admin</IC> (high-risk
            execution, chaos injection, user roles, API keys). Signup always defaults to{' '}
            <IC>viewer</IC> after the bootstrap admin.
          </li>
          <li>
            <strong>Argon2id &amp; Lockout:</strong> Passwords use RFC 9106 Argon2id (64 MB, 1
            pass, 2 threads, 16-byte CSPRNG salt). 5 failed logins trigger a 15-minute{' '}
            <IC>HTTP 429</IC> lockout.
          </li>
          <li>
            <strong>SSRF Protection:</strong> Outbound scrape and webhook URLs are validated against
            private/loopback/metadata CIDRs (<IC>127.0.0.0/8</IC>, <IC>10.0.0.0/8</IC>,{' '}
            <IC>172.16.0.0/12</IC>, <IC>192.168.0.0/16</IC>, <IC>169.254.0.0/16</IC>,{' '}
            <IC>::1</IC>, <IC>fc00::/7</IC>) with at most 5 re-validated redirects and a 1 MB
            response cap.
          </li>
          <li>
            <strong>Dry-Run &amp; Idempotency:</strong> New environment bindings default to dry-run
            (<IC>X-Dry-Run: true</IC>), and <IC>Idempotency-Key</IC> prevents duplicate execution.
          </li>
        </ul>
      </>
    ),
  },
];
