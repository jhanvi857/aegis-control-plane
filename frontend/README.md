# Aegis Frontend Console

React 19 + TypeScript + Vite + Tailwind v4 control plane UI for Aegis.

## How to Run

```bash
cd frontend
npm install
npm run dev
```

Build, lint, and test:

```bash
npm run build   # tsc -b && vite build
npm run lint    # oxlint
npm test        # node --test ../tests/frontend/*.test.mjs
```

Environment variables (optional):
- `VITE_API_URL` — REST API base URL (defaults to `http://localhost:8080/api`)
- `VITE_WS_URL` — WebSocket telemetry URL (defaults to `ws://localhost:8080/ws`)

## Hash Routes

Navigation uses hash routing so refreshes and deep links work without server rewrites. Unknown routes fall back to `#/overview`.

| Route | View |
| --- | --- |
| `#/overview` | Mission Control overview, health summary, topology, predictions, recovery log, charts, and audit stream |
| `#/topology` | Interactive dependency graph builder, validation drawer, and YAML/JSON import & export |
| `#/incidents` | Active & historical incidents list and Prediction & RCA analytics |
| `#/incidents/:id` | Incident detail with per-service ETA, blast radius graph, root-cause ranking, capability-filtered actions, and lifecycle timeline |
| `#/recovery` | Policy-gated recovery recommendations, human approval gate, and execution history |
| `#/services` | Registered service catalog with adapter badges, capability chips, freshness, and monitoring modes |
| `#/connections` | Telemetry intake snippets (OTLP / Prometheus / Docker / K8s) and application registration |
| `#/settings` | General gateway settings, Demo Mode toggle, and per-application Permissions tab |

## Demo Mode Toggle

Chaos and fault-injection controls (Dashboard presets, `ChaosControls`, `#/chaos`, and `#/experiments`) are hidden by default.

- Enable or disable **Demo Mode** under **Settings → General → Demo Mode (Chaos & Fault Injection)**.
- The setting is persisted in `localStorage` under `aegis_demo_mode` (default: `false`).
- When the backend reports `simulationMode: true` (`AEGIS_SIMULATE`), a persistent top banner (`Simulated actions: no real changes are made`) is displayed.
