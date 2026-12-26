"""Phase 0 lightweight reproduction script: 3 playground services in a chain.

Runs node-a -> node-b -> node-c and api-gateway (in-memory store, no Kafka/Prom/Grafana/Jaeger),
drives normal load, high load, and one fault on node-c, pushes OTLP metrics/traces to api-gateway,
records the exact telemetry windows to tests/fixtures/phase0_chain_telemetry.json, and prints
the observed incident state transitions.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request


ROOT = Path(__file__).resolve().parents[1]
GO_SERVICES = ROOT / "go-services"
TOPOLOGY_PATH = ROOT / "examples" / "phase0-chain" / "topology.yaml"
FIXTURE_PATH = ROOT / "tests" / "fixtures" / "phase0_chain_telemetry.json"


def http_json(
    url: str,
    method: str = "GET",
    payload: dict | None = None,
    headers: dict[str, str] | None = None,
    timeout: float = 5.0,
) -> tuple[int, dict]:
    data = None
    req_headers = dict(headers or {})
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            return exc.code, json.loads(raw)
        except json.JSONDecodeError:
            return exc.code, {"raw": raw}


def wait_ready(url: str, timeout_sec: float = 30.0) -> None:
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        try:
            status, _ = http_json(url, timeout=1.0)
            if 200 <= status < 500:
                return
        except Exception:
            pass
        time.sleep(0.25)
    raise RuntimeError(f"Service did not become ready at {url}")


def build_binaries(bin_dir: Path) -> dict[str, Path]:
    targets = {
        "api-gateway": ("./api-gateway", bin_dir / "api-gateway.exe"),
        "node-a": ("./playground/node-a", bin_dir / "node-a.exe"),
        "node-b": ("./playground/node-b", bin_dir / "node-b.exe"),
        "node-c": ("./playground/node-c", bin_dir / "node-c.exe"),
    }
    for name, (pkg, out_path) in targets.items():
        print(f"[phase0] Building {name}...")
        subprocess.run(
            ["go", "build", "-o", str(out_path), pkg],
            cwd=str(GO_SERVICES),
            check=True,
        )
    return {name: out_path for name, (_, out_path) in targets.items()}


def make_otlp_metrics(service_id: str, ts_ns: int, metrics: dict[str, float]) -> dict:
    otlp_metrics = []
    for name, value in metrics.items():
        otlp_metrics.append(
            {
                "name": name,
                "gauge": {
                    "dataPoints": [
                        {
                            "timeUnixNano": str(ts_ns),
                            "asDouble": float(value),
                        }
                    ]
                },
            }
        )
    return {
        "resourceMetrics": [
            {
                "resource": {
                    "attributes": [
                        {"key": "service.name", "value": {"stringValue": service_id}}
                    ]
                },
                "scopeMetrics": [{"metrics": otlp_metrics}],
            }
        ]
    }


def make_otlp_traces(ts_ns: int, trace_id_hex: str, spans: list[dict]) -> dict:
    # Build node-a -> node-b -> node-c spans per resource
    resource_spans = []
    for sp in spans:
        resource_spans.append(
            {
                "resource": {
                    "attributes": [
                        {"key": "service.name", "value": {"stringValue": sp["service"]}}
                    ]
                },
                "scopeSpans": [
                    {
                        "spans": [
                            {
                                "traceId": trace_id_hex,
                                "spanId": sp["span_id"],
                                "parentSpanId": sp["parent_span_id"],
                                "name": "POST /process",
                                "kind": 2 if sp["parent_span_id"] else 1,
                                "startTimeUnixNano": str(ts_ns - int(sp["duration_ms"] * 1e6)),
                                "endTimeUnixNano": str(ts_ns),
                                "attributes": (
                                    [{"key": "peer.service", "value": {"stringValue": sp["peer"]}}]
                                    if sp.get("peer")
                                    else []
                                ),
                                "status": {"code": 2 if sp.get("error") else 1},
                            }
                        ]
                    }
                ],
            }
        )
    return {"resourceSpans": resource_spans}


def drive_requests(url: str, count: int, concurrency: int) -> tuple[float, float]:
    latencies: list[float] = []
    errors = 0

    def one_call(idx: int) -> tuple[float, bool]:
        start = time.perf_counter()
        try:
            status, body = http_json(
                url,
                method="POST",
                payload={"trace_id": f"phase0-{int(start*1000)}-{idx}"},
                timeout=3.0,
            )
            elapsed_ms = (time.perf_counter() - start) * 1000.0
            failed = status >= 500 or body.get("status") != "OK"
            return elapsed_ms, failed
        except Exception:
            return (time.perf_counter() - start) * 1000.0, True

    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        for lat, failed in pool.map(one_call, range(count)):
            latencies.append(lat)
            if failed:
                errors += 1

    avg_lat = sum(latencies) / max(1, len(latencies))
    err_rate = errors / max(1, len(latencies))
    return avg_lat, err_rate


def main() -> int:
    procs: list[subprocess.Popen] = []
    with tempfile.TemporaryDirectory(prefix="aegis-phase0-") as tmp_dir:
        tmp_path = Path(tmp_dir)
        bins = build_binaries(tmp_path)

        base_env = os.environ.copy()
        gw_env = base_env.copy()
        gw_env.update(
            {
                "PORT": "18000",
                "AEGIS_SERVER_PORT": "18000",
                "AEGIS_OTLP_HTTP_PORT": "14318",
                "AEGIS_INGEST_TOKEN": "phase0-ingest-token",
                "AEGIS_BOOTSTRAP_ADMIN_EMAIL": "admin@enterprise.io",
                "AEGIS_BOOTSTRAP_ADMIN_PASSWORD": "Phase0AdminPassword!",
                "AEGIS_PROM_URL": "",
                "AEGIS_ALLOW_INTERNAL_METRICS": "false",
                "AEGIS_DEMO_MODE": "false",
                "AEGIS_TOPOLOGY_PATH": str(TOPOLOGY_PATH),
                "AEGIS_SCRAPE_INTERVAL_SEC": "2",
                "PYTHON_GRPC_ADDR": "127.0.0.1:59999",  # intentionally unused in lightweight phase0
            }
        )
        gw_log = open(tmp_path / "api-gateway.log", "w", encoding="utf-8")
        procs.append(
            subprocess.Popen(
                [str(bins["api-gateway"])],
                cwd=str(ROOT),
                env=gw_env,
                stdout=gw_log,
                stderr=subprocess.STDOUT,
            )
        )

        nodes = [
            ("node-a", "18081"),
            ("node-b", "18082"),
            ("node-c", "18083"),
        ]
        for node_id, port in nodes:
            n_env = base_env.copy()
            n_env.update(
                {
                    "NODE_ID": node_id,
                    "PORT": port,
                    "TOPOLOGY_PATH": str(TOPOLOGY_PATH),
                }
            )
            procs.append(
                subprocess.Popen(
                    [str(bins[node_id])],
                    cwd=str(ROOT),
                    env=n_env,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
            )

        try:
            try:
                wait_ready("http://127.0.0.1:18000/api/health")
            except Exception:
                gw_log.flush()
                print("--- api-gateway.log ---", file=sys.stderr)
                print((tmp_path / "api-gateway.log").read_text(encoding="utf-8", errors="replace"), file=sys.stderr)
                raise
            for _, port in nodes:
                wait_ready(f"http://127.0.0.1:{port}/health")

            status, login_resp = http_json(
                "http://127.0.0.1:18000/api/auth/login",
                method="POST",
                payload={
                    "email": "admin@enterprise.io",
                    "password": "Phase0AdminPassword!",
                },
            )
            if status != 200 or not login_resp.get("token"):
                raise RuntimeError(f"Login failed ({status}): {login_resp}")
            token = login_resp["token"]
            auth_headers = {"Authorization": f"Bearer {token}"}
            ingest_headers = {"X-Aegis-Ingest-Token": "phase0-ingest-token"}

            # Schedule: (phase_name, windows, req_count, concurrency)
            phases = [
                ("normal_load", 5, 5, 2),
                ("high_load", 5, 40, 10),
                ("fault_active", 5, 10, 4),
                ("post_fault_recovery", 10, 10, 4),
            ]

            recorded_windows = []
            window_idx = 0
            start_time = time.time()

            for phase_name, num_windows, req_count, concurrency in phases:
                if phase_name == "fault_active":
                    print("[phase0] Injecting latency fault (650ms) on node-c for 10s...")
                    http_json(
                        "http://127.0.0.1:18083/chaos/inject",
                        method="POST",
                        payload={"fault_type": "latency", "duration_sec": 10, "parameters": {"delay_ms": "650"}},
                    )
                elif phase_name == "post_fault_recovery":
                    print("[phase0] Clearing fault on node-c...")
                    http_json("http://127.0.0.1:18083/chaos/clear", method="POST", payload={})

                for _ in range(num_windows):
                    window_idx += 1
                    t0 = time.time()
                    e2e_lat_ms, e2e_err = drive_requests("http://127.0.0.1:18000/does-not-exist" if False else "http://127.0.0.1:18081/process", req_count, concurrency)
                    ts_ns = time.time_ns()

                    # Scrape /health of each node to get actual observed node metrics
                    otlp_metrics_batch = []
                    node_snapshots = {}
                    for node_id, port in nodes:
                        _, h = http_json(f"http://127.0.0.1:{port}/health")
                        lat_val = float(h.get("latency_ms", 0.0))
                        if lat_val <= 0:
                            lat_val = e2e_lat_ms / 3.0 if node_id != "node-a" else e2e_lat_ms
                        err_val = float(h.get("error_rate", 0.0))
                        if node_id == "node-a" and e2e_err > err_val:
                            err_val = e2e_err
                        metrics = {
                            "cpu_usage_percent": float(h.get("cpu", 22.0)),
                            "memory_usage_percent": float(h.get("memory", 35.0)),
                            "http.server.request.duration_ms": lat_val,
                            "http.server.request.error_rate": err_val,
                            "request_rate": float(req_count) / 2.0,
                        }
                        node_snapshots[node_id] = metrics
                        payload = make_otlp_metrics(node_id, ts_ns, metrics)
                        otlp_metrics_batch.append(payload)
                        st, _ = http_json(
                            "http://127.0.0.1:14318/v1/metrics",
                            method="POST",
                            payload=payload,
                            headers=ingest_headers,
                        )
                        if st != 200:
                            raise RuntimeError(f"OTLP metrics ingest failed: {st}")

                    trace_id = f"{window_idx:032x}"
                    trace_payload = make_otlp_traces(
                        ts_ns,
                        trace_id,
                        [
                            {"service": "node-a", "span_id": "1111111111111111", "parent_span_id": "", "peer": "node-b", "duration_ms": e2e_lat_ms, "error": e2e_err > 0.05},
                            {"service": "node-b", "span_id": "2222222222222222", "parent_span_id": "1111111111111111", "peer": "node-c", "duration_ms": e2e_lat_ms * 0.7, "error": node_snapshots["node-b"]["http.server.request.error_rate"] > 0.05},
                            {"service": "node-c", "span_id": "3333333333333333", "parent_span_id": "2222222222222222", "peer": "", "duration_ms": node_snapshots["node-c"]["http.server.request.duration_ms"], "error": node_snapshots["node-c"]["http.server.request.error_rate"] > 0.05},
                        ],
                    )
                    st, _ = http_json(
                        "http://127.0.0.1:14318/v1/traces",
                        method="POST",
                        payload=trace_payload,
                        headers=ingest_headers,
                    )
                    if st != 200:
                        raise RuntimeError(f"OTLP traces ingest failed: {st}")

                    _, pred = http_json(
                        "http://127.0.0.1:18000/api/predict",
                        method="POST",
                        payload={},
                        headers=auth_headers,
                    )
                    offset_ms = int((time.time() - start_time) * 1000)
                    print(
                        f"win={window_idx:02d} phase={phase_name:<20} state={pred.get('state'):<8} "
                        f"incident={str(pred.get('incident')):<5} root={pred.get('rootCauseServiceId') or '-':<6} "
                        f"node_c_lat={node_snapshots['node-c']['http.server.request.duration_ms']:.1f}ms"
                    )
                    recorded_windows.append(
                        {
                            "window": window_idx,
                            "phase": phase_name,
                            "offset_ms": offset_ms,
                            "otlp_metrics": otlp_metrics_batch,
                            "otlp_traces": trace_payload,
                            "observed_prediction": {
                                "state": pred.get("state"),
                                "incident": pred.get("incident"),
                                "rootCauseServiceId": pred.get("rootCauseServiceId"),
                                "failureProbability": pred.get("failureProbability"),
                            },
                        }
                    )
                    elapsed = time.time() - t0
                    if elapsed < 2.0:
                        time.sleep(2.0 - elapsed)

            FIXTURE_PATH.parent.mkdir(parents=True, exist_ok=True)
            FIXTURE_PATH.write_text(
                json.dumps(
                    {
                        "recorded_at": datetime.now(timezone.utc).isoformat(),
                        "topology": "node-a -> node-b -> node-c",
                        "windows": recorded_windows,
                    },
                    indent=2,
                ),
                encoding="utf-8",
            )
            print(f"[phase0] Saved {len(recorded_windows)} windows to {FIXTURE_PATH}")
        finally:
            for p in procs:
                p.terminate()
            for p in procs:
                try:
                    p.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    p.kill()
            gw_log.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
