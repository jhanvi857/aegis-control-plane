import { Callout } from '../../components/Callout';
import { CodeBlock } from '../../components/CodeBlock';
import { DataTable } from '../../components/DataTable';
import { H2, IC } from '../../components/DocTypography';
import type { DocPage } from '../../types/docs';

export const usingAegisPages: DocPage[] = [
  {
    id: 'dashboard-guide',
    slug: 'dashboard-guide',
    title: 'Dashboard Guide',
    description:
      'Navigate the Aegis operator web console: Overview, Topology Explorer, Incidents, Recovery Approvals, Services, Connections, and Settings.',
    sectionId: 'using-aegis',
    headings: [
      { id: 'control-plane-views', title: 'Control Plane Views', level: 2 },
      { id: 'demo-views', title: 'Demo Views (Chaos & Experiments)', level: 2 },
      { id: 'toolbar-banners', title: 'Toolbar, Time-Travel & Status Banners', level: 2 },
    ],
    searchText:
      'dashboard guide frontend ui overview topology incidents recovery services connections settings chaos experiments simulation banner time travel',
    render: () => (
      <>
        <H2 id="control-plane-views">Control Plane Views</H2>
        <p>
          The React dashboard (<IC>http://localhost:5173</IC>) connects to <IC>api-gateway</IC>{' '}
          and organizes operations into seven core views in the left sidebar:
        </p>
        <DataTable
          headers={['View', 'Route', 'Purpose']}
          rows={[
            [
              'Overview',
              <IC>#/overview</IC>,
              'System-wide health summary, active incident count, telemetry freshness coverage, and quick navigation.',
            ],
            [
              'Topology',
              <IC>#/topology</IC>,
              'Interactive directed dependency graph (caller -> dependency), edge provenance, and SCC cycle highlights.',
            ],
            [
              'Incidents',
              <IC>#/incidents</IC>,
              'Active and historical incidents; click any incident for Incident Detail (RCA candidates, uncertainty notes, BFS blast radius).',
            ],
            [
              'Recovery',
              <IC>#/recovery</IC>,
              'Pending approval queue, 4-state plan lifecycle tracking, manual Approve/Reject/Execute controls, and audit history.',
            ],
            [
              'Services',
              <IC>#/services</IC>,
              'Per-service telemetry drill-down, health status (healthy, degraded, unknown, offline), and signal coverage.',
            ],
            [
              'Connections',
              <IC>#/connections</IC>,
              'Onboarding wizard, OTLP/Prometheus scrape target configuration, dynamic service registry, and connection tests.',
            ],
            [
              'Settings',
              <IC>#/settings</IC>,
              'System mode, user management, machine API key creation (Admin), and password updates.',
            ],
          ]}
        />

        <H2 id="demo-views">Demo Views (Chaos &amp; Experiments)</H2>
        <p>
          When Demo Mode is enabled in the UI, two additional views appear under the{' '}
          <strong>Demo</strong> sidebar section:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Chaos (<IC>#/chaos</IC>):</strong> Trigger synthetic faults (<IC>cpu_stress</IC>,
            latency, packet loss, service kill) against playground or test services (requires{' '}
            <IC>Admin</IC> role).
          </li>
          <li>
            <strong>Experiments (<IC>#/experiments</IC>):</strong> Inspect benchmark and chaos
            experiment runs.
          </li>
        </ul>

        <H2 id="toolbar-banners">Toolbar, Time-Travel &amp; Status Banners</H2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Live Polling &amp; Pause:</strong> The top toolbar lets you pause/resume live
            telemetry polling and inspect breadcrumbs.
          </li>
          <li>
            <strong>Simulation Banner:</strong> Displays prominently whenever{' '}
            <IC>AEGIS_SIMULATE=true</IC> is active so operators never confuse simulated actions
            with real infrastructure changes.
          </li>
          <li>
            <strong>Time-Travel Replay Bar:</strong> Appears when replaying historical incident
            windows.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'troubleshooting',
    slug: 'troubleshooting',
    title: 'Troubleshooting',
    description:
      'Diagnose and resolve common issues with telemetry ingestion, staleness, Docker executor errors, cyclic topologies, and authentication.',
    sectionId: 'using-aegis',
    headings: [
      { id: 'service-unknown-stale', title: 'Service Stuck in "unknown" or Stale', level: 2 },
      { id: 'otlp-401-errors', title: 'OTLP 401 Unauthorized on :4318', level: 2 },
      { id: 'docker-executor-errors', title: 'Docker Executor & ErrUnsupportedAction', level: 2 },
      { id: 'blocked-topology-issue', title: 'Plan Status is "blocked_topology"', level: 2 },
      { id: 'ssrf-lockout-issues', title: 'SSRF Blocks & Login 429 Lockouts', level: 2 },
    ],
    searchText:
      'troubleshooting unknown stale otlp 401 x-aegis-token docker executor ErrUnsupportedAction blocked_topology ssrf 429 lockout',
    render: () => (
      <>
        <H2 id="service-unknown-stale">Service Stuck in &quot;unknown&quot; or Stale</H2>
        <p>
          Aegis never marks a service healthy without fresh evidence. If a service appears as{' '}
          <IC>unknown</IC>:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Check Scrape / Export Interval:</strong> Telemetry older than{' '}
            <IC>2 * AEGIS_SCRAPE_INTERVAL_SEC</IC> is marked stale. Ensure{' '}
            <IC>OTEL_METRIC_EXPORT_INTERVAL</IC> is fast enough or increase{' '}
            <IC>AEGIS_SCRAPE_INTERVAL_SEC</IC>.
          </li>
          <li>
            <strong>Container Networking:</strong> Ensure your app does not use <IC>localhost</IC>{' '}
            when inside Docker; use the Compose service name or <IC>host.docker.internal</IC>.
          </li>
          <li>
            <strong>Check Discovered Targets:</strong> Query <IC>GET /api/debug/targets</IC> with
            a Viewer+ token to verify active Prometheus targets and last scrape errors.
          </li>
        </ul>

        <H2 id="otlp-401-errors">OTLP 401 Unauthorized on :4318</H2>
        <p>
          When <IC>AEGIS_INGEST_TOKEN</IC> is set on <IC>api-gateway</IC>, every OTLP request must
          include the <IC>x-aegis-token</IC> header:
        </p>
        <CodeBlock
          language="bash"
          code={`export OTEL_EXPORTER_OTLP_HEADERS="x-aegis-token=<your-AEGIS_INGEST_TOKEN>"`}
        />

        <H2 id="docker-executor-errors">Docker Executor &amp; ErrUnsupportedAction</H2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Non-container actions fail:</strong> <IC>DockerAdapter</IC> only executes{' '}
            <IC>restart</IC> and <IC>scale</IC>. Actions like <IC>flush_cache</IC>,{' '}
            <IC>increase_pool</IC>, or <IC>circuit_break</IC> return{' '}
            <IC>ErrUnsupportedAction</IC> unless handled by a registered Action Contract v1 webhook
            (or <IC>AEGIS_SIMULATE=true</IC> for testing).
          </li>
          <li>
            <strong>Socket permission denied:</strong> Verify you started Compose with{' '}
            <IC>-f docker-compose.recovery-docker.yml</IC> so <IC>/var/run/docker.sock</IC> is
            mounted.
          </li>
        </ul>

        <H2 id="blocked-topology-issue">Plan Status is &quot;blocked_topology&quot;</H2>
        <p>
          This is expected safety behavior when the affected dependency subgraph contains a cycle
          (detected by Tarjan&apos;s SCC). Review the cyclic group in the Topology view, break the
          circular dependency or intervene manually on the affected services, and avoid forcing
          sequential automation over cyclic meshes.
        </p>

        <H2 id="ssrf-lockout-issues">SSRF Blocks &amp; Login 429 Lockouts</H2>
        <Callout variant="note" title="Login Lockout (HTTP 429)">
          5 consecutive failed login attempts lock an account for 15 minutes. Wait for the lockout
          timer to expire or use another Admin account to manage access.
        </Callout>
        <p>
          If a Prometheus scrape or webhook URL is rejected by SSRF validation, confirm it does not
          resolve to a blocked metadata IP (<IC>169.254.0.0/16</IC>) or disallowed private range
          outside your configured internal target rules.
        </p>
      </>
    ),
  },
];
