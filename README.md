# Aegis

[![CI](https://github.com/jhanvi857/aegis-control-plane/actions/workflows/ci.yml/badge.svg)](https://github.com/jhanvi857/aegis-control-plane/actions/workflows/ci.yml)

Aegis is a self-hosted, application-agnostic resilience control plane. One central **Core** (`api-gateway` in Go + `python-ml` for detection/RCA + `frontend` UI + PostgreSQL) ingests OpenTelemetry and Prometheus signals, owns the incident lifecycle in Go, gates recovery behind policy and operator approval, and dispatches signed actions to a pull-based **`recovery-agent`** with runtime-specific executors (`docker`, `systemd`, `kubernetes`, `aws-ecs`, `aws-ec2`, `render`, `railway`).

---

## Architecture & Control Flow

```mermaid
flowchart TD
    App["Target Services / Mesh"]
    GW["Core: api-gateway (Go :8000 / OTLP :4318)"]
    ML["Intelligence: python-ml (gRPC :50051)"]
    DB[("PostgreSQL (001..009 migrations)")]
    Agent["Pull-Based recovery-agent (Go)"]
    Execs["Executors: Docker / systemd / K8s / AWS / Render / Railway"]

    App -->|"OTLP HTTP (:4318) / Prometheus Pull"| GW
    GW -->|"gRPC PredictRequest"| ML
    ML -->|"Anomaly + RCA Candidates + Plan"| GW
    GW -->|"Go Incident State Machine + Policy/Approval Gate"| DB
    Agent -->|"GET /agent/poll (API Key + X-Agent-ID, Atomic Claim + Lease)"| GW
    Agent -->|"HMAC Verify + Local Allowlist + ActionTimeout"| Execs
    Execs -->|"Restart / Scale"| App
    Agent -->|"POST /agent/result (Idempotent / UNKNOWN on Crash)"| GW
    App -.->|"Fresh Post-Action Telemetry"| GW
    GW -->|"Single Verification Path (3 Healthy Buckets)"| DB
```

---

## Key Design Decisions

1. **Go Alone Owns Incidents (`HEALTHY -> PENDING -> OPEN -> RECOVERING -> CLOSED`)**
   - Implemented in `go-services/api-gateway/routes/incident_lifecycle.go` (`evaluateIncidentLifecycle`) and persisted via `005_incident_lifecycle.sql` (`MemoryStore` and `PostgresStore`).
   - Configurable open/close windows (`AEGIS_INCIDENT_OPEN_WINDOWS`, default `3`; `AEGIS_INCIDENT_CLOSE_WINDOWS`, default `5`), stable `inc-<sha256>` IDs, and dependency-aware grouping (`pickDeepestUnhealthyRoot` over `caller -> dependency` edges).
   - Missing or stale telemetry resets `GoodWindows = 0` and **never** closes an active incident.

2. **Pull-Based Agent with Atomic Claim, Lease, and No Auto-Replay**
   - `recovery-agent` (`go-services/recovery-agent/agent.go`) polls `/agent/poll` with an application-scoped `X-API-Key` and a persistent per-agent `X-Agent-ID`.
   - `PostgresStore.ClaimQueuedActions` uses `FOR UPDATE SKIP LOCKED` (`006_agent_claim_lease.sql`) with a configurable lease (`AEGIS_AGENT_LEASE_SEC`, default `180`, renewed by `/agent/heartbeat`), and never re-dispatches expired started actions (transitions them to `UNKNOWN`).
   - `/agent/result` is idempotent on re-delivery of the same finalized state. If the agent crashes mid-action (`Started: true`, empty `Status` in its local state file), on restart it reports `UNKNOWN` and **never** auto-replays the command.

3. **Common `Executor` Interface & Agent-Local Secrets**
   - Every runtime implements `Executor` (`Name()`, `Execute(...)`) in `go-services/recovery-agent/executor.go`.
   - All executors enforce a local `targets` allowlist, `MinReplicas`/`MaxReplicas` bounds, and per-action `ActionTimeout` (`context.WithTimeout`, default `60s`). Provider secrets (`AEGIS_AGENT_API_KEY`, `AEGIS_ACTION_SIGNING_SECRET`, `RENDER_API_KEY`, `RAILWAY_API_TOKEN`, AWS credentials/IAM) stay on the agent.

4. **Single Recovery Verification Path Using Fresh Telemetry**
   - All recovery paths (`AgentResultHandler`, `ExecuteRecoveryActionHandler`, `ExecuteAutonomousRecovery`) converge on `startRecoveryVerification` in `go-services/api-gateway/routes/recovery.go`.
   - Command success alone marks `AgentSucceeded`, never `Verified`. Marking `Verified` requires fresh post-action telemetry across 3 consecutive healthy buckets (`hasThreeHealthyVerificationWindows`), plus `replicas` and `rps` checks for `SCALE_UP`.

---

## Services and Components

| Component | Path | Role |
|---|---|---|
| `api-gateway` | `go-services/api-gateway/` | OTLP intake (`:4318`), Prometheus scraper, Go incident state machine, RBAC/Auth, policy/approval gates, `/agent/poll` & `/agent/result`, recovery verification. |
| `recovery-agent` | `go-services/recovery-agent/` | Pull-based agent with `docker`, `systemd`, `kubernetes`, `aws-ecs`, `aws-ec2`, `render`, and `railway` executors. |
| `python-ml` | `python-ml/` | Threshold + rolling baseline detection (`service_detector.py`), Tarjan SCC/condensation/BFS/DFS graph analysis, explainable RCA ranking. |
| `recovery-engine` | `go-services/recovery-engine/` | Policy/approval gate and action dispatch helpers. |
| `frontend` | `frontend/` | React/Vite operator console (`:5173` dev / `:80` container). |
| `deploy` | `deploy/helm/aegis-agent/`, `deploy/aws/iam/` | Least-privilege Kubernetes Helm chart (`Role` on `deployments`/`statefulsets` + `/scale`) and least-privilege AWS IAM policy templates. |

---

## Quick Setup (Self-Hosted)

### 1. Environment & Core Stack (Docker Compose)
```bash
cp .env.example .env
# Edit .env with strong POSTGRES_PASSWORD, AEGIS_AUTH_SECRET, AEGIS_ACTION_SIGNING_SECRET, AEGIS_ENCRYPTION_KEY, AEGIS_BOOTSTRAP_ADMIN_PASSWORD
docker compose --profile core up --build -d
```

### 2. Optional Pull-Based Recovery Agent (Docker Compose)
```bash
# Configure targets in examples/recovery-agent/agent.json and set agent env vars
docker compose -f docker-compose.yml -f docker-compose.recovery-agent.yml --profile core --profile recovery-agent up --build -d recovery-agent
```

### 3. Kubernetes Helm Chart (Agent)
```bash
helm install aegis-agent ./deploy/helm/aegis-agent \
  --set agent.gatewayUrl="https://aegis-api-gateway:8000" \
  --set agent.appId="<app-id>" \
  --set secrets.existingSecret="aegis-agent-secrets" \
  --set tls.existingSecret="aegis-agent-tls"
```
> **Note:** `docker-compose.recovery-agent.yml` and `docker-compose.recovery-docker.yml` document the security risk of mounting `/var/run/docker.sock` (root-equivalent host access) and leave the socket mount disabled by default in `docker-compose.recovery-agent.yml`.

### 4. Lightweight Demo Script
Start Core, then run:
```bash
./scripts/demo.sh
```
For Phase 0 deterministic chain replay without Docker:
```bash
python scripts/reproduce_phase0.py
```

---

## Running Tests

```bash
# Go (Core + recovery-agent + all packages)
cd go-services && go test ./...

# Python (detection, graph algorithms, RCA, planner)
pytest tests/python-ml

# Frontend (unit tests + TypeScript/Vite build)
cd frontend && npm test && npm run build
```

---

## Support Matrix & Test Status

| Feature / Executor | Capabilities | Test Status |
|---|---|---|
| Go incident lifecycle (`HEALTHY`..`CLOSED`) + migrations `001..009` | Background-loop window advancement (read-only APIs), independent fault separation, stale-telemetry guard | **TESTED in CI** (`go test ./...` unit/in-memory + live PostgreSQL 16 migration & gateway startup on empty/old schemas in `postgres-migrations-and-gateway`) |
| Agent single-action claim, lease heartbeat, per-agent credentials & signing keys, `UNKNOWN` resolution | `LIMIT 1` claim, no re-run of started actions, conditional updates, fsync state, 409 preservation | **TESTED in CI** (`go test ./...` in-memory/`httptest` + live PostgreSQL 16 `ClaimQueuedActions` tests in `postgres-migrations-and-gateway`) |
| Per-action verification & restart resumption | Idle `SCALE_UP` without `RPS > 0`, `ResumePendingVerifications` on startup, fresh-signal checks for `FLUSH_CACHE`/`INCREASE_POOL` | **TESTED in CI** (`go test ./...`, `phase3_decisions_test.go`) |
| `docker` executor (`executor_docker.go`) | `RESTART` (`docker restart`), `SCALE` (Compose) | **LIVE TESTED in CI** (`TestLiveDockerContainerRestartEndToEnd` against a live Alpine container in `docker-e2e`) + mock-tested (`fakeRunner`) |
| `systemd` executor (`executor_systemd.go`) — **Experimental** | `RESTART` (`systemctl restart <unit>`) | **Experimental (mock-tested only)** (`fakeRunner`); live `systemctl` **NOT TESTED** |
| `kubernetes` executor (`executor_kubernetes.go`) + Helm chart — **Experimental** | `RESTART` & `SCALE` (`Deployment`/`StatefulSet`) + strict rollout check (no old replicas), PVC state, port `8000`, TLS secrets | **Experimental (mock-tested only)** (`client-go/kubernetes/fake`); live cluster & Helm install **NOT TESTED** |
| `aws-ecs` & `aws-ec2` executors (`executor_aws.go`) + IAM policies — **Experimental** | ECS `UpdateService`, EC2 SSM `SendCommand` + polling, ASG `SetDesiredCapacity` | **Experimental (mock-tested only)** (fake ECS/SSM/ASG clients); live AWS **NOT TESTED** |
| `render` & `railway` executors (`executor_render.go`, `executor_railway.go`) — **Experimental** | Render REST restart/scale (`AUTOSCALE`/`cron_job` -> `unsupported`); Railway GraphQL v2 | **Experimental (mock-tested only)** (`httptest.Server`); live Render/Railway **NOT TESTED** |
| Auth, RBAC, OTLP auth, restricted public signup, remote agent TLS | Argon2id, scoped API keys, HMAC replay protection, TLS enforcement | **TESTED in CI** (`security_matrix_test.go`, `phase4_security_test.go`, `phase2_reliability_test.go`) |
| Python deterministic detection, graph algorithms, RCA | Threshold + rolling baseline, saturation detector, Tarjan SCC, BFS/DFS, memory-leak rule | **TESTED in CI** (`pytest tests/python-ml` in `python-tests`) |
| Frontend build | TypeScript + Vite production bundle | **TESTED in CI** (`npm ci && npm run build` in `frontend-build`; `npm test` locally) |
| Security & conformance | `govulncheck`, `pip-audit`, `npm audit`, `gitleaks`, `make conformance` (`shopkart` + `mini-mesh`) | **TESTED in CI** (`security-and-dependency-scans`, `conformance`) |

---

## Repository Structure

```text
aegis-control-plane/
├── configs/                # Topology, metric mappings, and detection rule configs
├── deploy/                 # Kubernetes Helm chart (deploy/helm/aegis-agent) & AWS IAM policies (deploy/aws/iam)
├── examples/               # Optional example fixtures (mini-mesh, shopkart, phase0-chain, recovery-agent)
├── experiments/            # Offline notebooks, model training, and RCAEval evaluation scripts
├── frontend/               # React/Vite operator dashboard
├── go-services/            # Go control plane (api-gateway, recovery-agent, recovery-engine, orchestrator-adapter, playground)
├── proto/                  # Protobuf contracts for telemetry, graphs, prediction, and recovery
├── python-ml/              # Python deterministic detection, graph algorithms, RCA, and recovery planner
├── scripts/                # demo.sh, reproduce_phase0.py, conformance.py, gen_proto.*
├── tests/                  # Python, frontend, and Phase 0 fixture tests
└── docker-compose*.yml     # Compose definitions for Core and recovery-agent
```
