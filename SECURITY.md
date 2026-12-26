# Security posture and audit notes

This file records the local security review and the controls currently expected for Aegis. It is not a certification. Aegis currently provides one shared control plane per deployment; it does not claim isolation between independent organizations. Run a separate deployment per organization.

## Required deployment settings

- Use `AEGIS_ENV=production`, terminate HTTPS at the gateway or a trusted ingress, and configure the gateway TLS certificate and key when TLS terminates in Aegis.
- When the frontend proxy terminates TLS before the API, set `AEGIS_TRUSTED_PROXY_TLS_TERMINATION=true` and keep the gateway port on a trusted private network. For direct API TLS, set `AEGIS_TLS_ENABLED=true` and mount its certificate and key.
- Set independent, randomly generated values of at least 32 characters for `AEGIS_ACTION_SIGNING_SECRET`, `AEGIS_ENCRYPTION_KEY`, `AEGIS_INGEST_TOKEN`, and `AEGIS_RECOVERY_TOKEN`. Do not reuse values between environments. Store them in a secret manager and rotate them after exposure.
- Set independent values of at least 32 characters for `AEGIS_AUDIT_SIGNING_SECRET` and `AEGIS_CHAOS_TOKEN`.
- For production service links, mount a private CA and service certificates in `${AEGIS_GRPC_CERT_DIR}`. API gateway and recovery engine need client certificates; Python gRPC, recovery engine HTTP, and chaos engine HTTP need server certificates with correct service DNS names in SANs. Production startup fails closed if required certificate paths or files are missing or invalid.
- Use PostgreSQL with `sslmode=verify-full`; do not publish its port. Keep Redis, Kafka, Python serving, recovery engine, and chaos engine on private networks.
- Keep `AEGIS_BIND_ADDR` at `127.0.0.1` for local Compose. Change it only when a trusted ingress and host firewall restrict access.
- Provide explicit `AEGIS_CORS_ALLOWED_ORIGINS` values for the deployed frontend. Do not use `*` with credentials.
- New public signups receive the viewer role. Grant operator and admin roles through a trusted administrative process.
- High-risk recovery requires a separate approver. Approval is bound to the target and action payload and expires after five minutes. Agents must return the current claim token before the lease expires.
- Restrict Kubernetes service-account permissions to named resources. The chart emits no deployment/statefulset permissions when resource allowlists are empty.

## Local development

1. Run `powershell -ExecutionPolicy Bypass -File scripts/setup-local.ps1`. It fills only missing development secrets in `.env`, keeps existing non-empty secret values, binds published ports to loopback, enables the development-only private-target override, and leaves TLS disabled.
2. Start the local stack with `docker compose --profile core --profile playground up --build`.
3. Read `AEGIS_BOOTSTRAP_ADMIN_PASSWORD` from your local `.env` to sign in. Do not paste it into logs or commit `.env`.

Production rejects the development-only internal-target override. Production also requires the secret lengths, certificate files, HTTPS service URLs, protected origins, and verified PostgreSQL TLS described above.

## HTTP endpoint inventory

The router is defined in `go-services/api-gateway/routes/router.go`. All listed routes accept `OPTIONS` for CORS preflight; preflight does not authorize the corresponding operation. Routes other than health probes, login/signup, OTLP intake, and app-agent endpoints require a session or API key and role middleware. Shared telemetry, topology, incident, and recovery data require operator role. App records are owner-scoped, and app-agent keys are scoped to one app.

| Route(s) | Methods | Auth / role | Scope and notes |
|---|---|---|---|
| `/health`, `/healthz`, `/readyz` | GET | Public | Liveness/readiness only; readiness can disclose dependency availability. |
| `/metrics` | GET | Operator | Prometheus exposition is authenticated; configure the scraper with an operator credential and keep the route private. |
| `/v1/traces`, `/v1/metrics`, `/v1/logs` | POST | Ingest token when configured | OTLP body limit is higher than normal API limit; must remain network restricted. |
| `/api/auth/login`, `/api/auth/signup` | POST | Public; login rate limited | Signup creates viewer only; password complexity enforced. |
| `/api/auth/me`, `/api/auth/logout`, `/api/auth/change-password` | GET/POST | Viewer | Session self-service. |
| `/api/topology`, `/api/topology/list`, `/api/telemetry/services`, `/api/telemetry/services/{id}`, `/api/telemetry/alerts`, `/api/telemetry/logs`, `/api/experiments`, `/api/chaos/active`, `/api/chaos` (GET), `/api/predict`, `/api/incidents`, `/api/prediction/latest`, `/api/prediction/history`, `/api/recovery` (GET), `/api/recovery/recommendations`, `/api/recovery/pending`, `/api/recovery/history`, `/api/recovery/policy-check`, `/api/recovery/status/{id}`, `/api/recovery/autonomous` (GET), `/api/registry/services`, `/api/registry/services/{id}`, `/api/registry/edges`, `/api/registry/suggestions`, `/api/registry/validate`, `/api/registry/export`, `/api/registry/versions`, `/api/system/mode` (GET), `/api/connect` | GET; predict also POST; policy-check POST | Operator | Shared single-deployment control plane. Viewer accounts are denied access to shared runtime/control-plane collections. |
| `/debug/decision-trace`, `/api/debug/decision-trace`, `/api/debug/targets` | GET | Admin | Diagnostic endpoints; restrict at ingress in production. |
| `/api/apps`, `/api/apps/{id}` | GET | Viewer | Application list filtered by owner; individual reads require owner or admin. |
| `/api/apps/{id}/services/{service}/permissions` | PUT | Operator | Owner or admin check. |
| `/api/topology/select`, `/api/recovery` (POST), `/api/recovery/approve`, `/api/recovery/reject`, `/api/recovery/execute`, `/api/recovery/rollback/{id}`, `/api/recovery/autonomous` (POST), `/api/audit-logs`, `/api/registry/services` (POST), `/api/registry/services/{id}` (PUT/DELETE), `/api/registry/services/{id}/test-connection`, `/api/registry/services/{id}/test-recovery-connection`, `/api/registry/edges` (POST), `/api/registry/edges/{source}/{target}`, `/api/registry/suggestions/{id}/accept`, `/api/registry/suggestions/{id}/reject`, `/api/registry/import`, `/api/apps` (POST), `/api/apps/{id}/actions`, `/api/apps/{id}/actions/{action}/approve`, `/api/telemetry/spans`, `/api/telemetry/metrics`, `/api/system/mode` (POST) | POST/PUT/DELETE as routed | Operator | Application actions are owner-scoped; proposals cannot be approved by their proposer. Recovery policy and approval checks apply. Other registry and control-plane records are shared. |
| `/agent/poll`, `/agent/result` | GET/POST | App-scoped API key | Action result must match agent identity, current lease, and claim token. |
| `/ingest` | POST | App-scoped API key | Body limit applies. Confirm app-key scopes and per-app rate limits at deployment. |
| `/api/chaos` (POST), `/api/chaos/inject`, `/api/chaos/stop/{id}`, `/api/auth/revoke`, `/api/users`, `/api/users/{id}/role`, `/api/keys`, `/api/keys/{id}` | POST/GET/PUT/DELETE as routed | Admin | Destructive actions and user/key administration. |

## Ports and exposure

Compose host publications default to `127.0.0.1` through `AEGIS_BIND_ADDR`: gateway 8000 and OTLP HTTP 4318, frontend 5173, Redis 6379, Kafka 9092/29092, Zookeeper 2181, and optional playground service ports. PostgreSQL is not host-published by the main Compose file. Python gRPC uses port 50051 and binds `[::]` inside its container; production requires mTLS. Recovery and chaos HTTP use ports 8092 and 8091, require an internal token, and require mTLS in production. Telemetry agents and optional playground services remain plaintext and should stay on a trusted private network.

## Remediations made in this review

- Enforced role checks regardless of the former strict-RBAC toggle; removed public signup role selection.
- Replaced default signing/encryption fallbacks with required configured secrets. Encrypted credentials need re-encryption with the new configured key; values encrypted with the former fallback cannot be recovered by the new key.
- Stored session identifiers as hashes and added a one-time migration for persisted session IDs. Browser sessions use HttpOnly cookies, same-site behavior, and origin checks for cookie-authenticated unsafe requests.
- Bound high-risk approvals to payload digests and a short expiry, required a distinct approver, and removed caller self-approval.
- Bound app action proposals to owners, prevented proposer self-approval, and bound agent results to an active lease and claim token.
- Added SSRF checks with DNS revalidation at connect time, disabled proxy use for outbound validation requests, and validated redirects.
- Added request size limits, login source rate limiting, production mTLS for gRPC and recovery/chaos HTTP, internal service bearer authentication, signed audit hash chaining with verification on reads, safer Compose defaults, and non-root recovery-agent execution without a Docker socket mount.

## Findings requiring deployment follow-up

| Severity | Finding | Evidence / remaining work |
|---|---|---|
| High | Multi-organization tenant isolation is unsupported. | Runtime records are intentionally shared by operators in one deployment, and models do not carry tenant IDs. Aegis is single-tenant per deployment; do not host independent organizations in one deployment. |
| Medium | Audit chain needs independent immutable retention. | HMAC chaining detects edits/deletions while the signing key remains separate from the database. A compromised application and signing key could rewrite the chain; export to an independently controlled append-only system for stronger guarantees. |
| Medium | Agent and telemetry rate limits need deployment validation. | Login is rate limited and request sizes are capped; per-key abuse behavior for telemetry and agent polling was not tested against a running stack. |
| Medium | Login IP rate limiting is per process. | Multi-replica deployments can distribute attempts across replicas. Add a shared rate-limit backend before exposing login broadly at scale. |
| Medium | Runtime image and dependency scan completion is blocked by local tooling availability. | Docker Desktop was manually paused during the final scan attempt. Gitleaks, govulncheck, pip-audit, npm audit, and image scan results must be recorded once scanner execution is available. |

## Verification boundaries

No live containers were running at the time of the review, and Docker Desktop later reported that it was manually paused. This review did not execute live cross-user attacks, replay against a running agent, live SSRF against a controlled network, TLS downgrade tests, PostgreSQL role/IAM tests, Kubernetes cluster tests, or image-layer scans. Full Git history and the old public repository history still require a successful Gitleaks run with redacted output. Rotate any credential found in repository history; deleting it from the current tree does not revoke it.
