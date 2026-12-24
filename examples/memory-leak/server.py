"""Small Prometheus demo with a controllable, restartable memory trend."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
import json
import threading
import time

SERVICE_NAME = os.getenv("SERVICE_NAME", "memory-leak-demo")
START_PERCENT = float(os.getenv("MEMORY_START_PERCENT", "35"))
LIMIT_PERCENT = float(os.getenv("MEMORY_LIMIT_PERCENT", "90"))
MIN_TIME_TO_LIMIT_SECONDS = float(os.getenv("MEMORY_LEAK_MIN_TIME_TO_LIMIT_SECONDS", "600"))
CONFIGURED_LEAK_RATE = float(os.getenv("MEMORY_LEAK_PERCENT_PER_SECOND", "0.03"))
WARMUP_SECONDS = float(os.getenv("WARMUP_SECONDS", "0"))


def effective_leak_rate(start_percent, limit_percent, configured_rate, minimum_time_to_limit_seconds):
    if limit_percent <= start_percent:
        raise ValueError("MEMORY_LIMIT_PERCENT must be greater than MEMORY_START_PERCENT")
    if minimum_time_to_limit_seconds <= 0 or configured_rate <= 0:
        raise ValueError("memory leak rate and minimum time to limit must be positive")
    return min(configured_rate, (limit_percent - start_percent) / minimum_time_to_limit_seconds)


LEAK_RATE = effective_leak_rate(START_PERCENT, LIMIT_PERCENT, CONFIGURED_LEAK_RATE, MIN_TIME_TO_LIMIT_SECONDS)
started = time.monotonic()
lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/health":
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"ok")
            return
        if self.path == "/admin/state":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"status": "healthy", "service": SERVICE_NAME}).encode())
            return
        if self.path != "/metrics":
            self.send_error(404)
            return
        elapsed = max(0.0, time.monotonic() - started - WARMUP_SECONDS)
        with lock:
            memory = min(LIMIT_PERCENT, START_PERCENT + elapsed * LEAK_RATE)
        latency = 20.0 + max(0.0, memory - START_PERCENT) * float(os.getenv("LATENCY_RISE_PER_MEMORY_PERCENT", "0.2"))
        body = (f'# HELP memory_usage_percent Simulated process memory percent\n'
                f'# TYPE memory_usage_percent gauge\n'
                f'memory_usage_percent{{service="{SERVICE_NAME}"}} {memory:.5f}\n'
                f'# HELP p95_latency_ms Simulated supporting latency signal\n'
                f'# TYPE p95_latency_ms gauge\n'
                f'p95_latency_ms{{service="{SERVICE_NAME}"}} {latency:.5f}\n').encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; version=0.0.4")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path not in {"/admin/restart", "/aegis/actions/restart"}:
            self.send_error(404)
            return
        global started
        with lock:
            started = time.monotonic()
        self.send_response(202)
        self.end_headers()
        self.wfile.write(b"restarted")

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.getenv("PORT", "9108"))), Handler).serve_forever()
