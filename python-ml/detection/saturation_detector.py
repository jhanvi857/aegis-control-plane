"""Deterministic multi-signal, consecutive-window saturation detection."""

from __future__ import annotations

from collections import defaultdict, deque
from datetime import datetime
import math
from typing import Any, Mapping

import yaml


class SaturationDetector:
    REQUIRED = ("rps", "cpu_usage", "p99_latency_ms", "error_rate", "queue_depth")

    def __init__(self, slo_ms: float = 500.0, cpu_limit: float = 85.0,
                 queue_limit: float = 10.0, error_limit: float = 0.05,
                 windows: int = 3, max_age_seconds: float = 30.0,
                 service_limits: Mapping[str, Mapping[str, float]] | None = None) -> None:
        self.defaults = {"slo_ms": slo_ms, "cpu_limit": cpu_limit,
                         "queue_limit": queue_limit, "error_limit": error_limit}
        self.windows = windows
        self.max_age_seconds = max_age_seconds
        self.service_limits = dict(service_limits or {})
        self._history: dict[str, deque[dict[str, float]]] = defaultdict(lambda: deque(maxlen=windows))
        self._last_bucket: dict[str, int] = {}
        self._last_result: dict[str, dict[str, Any]] = {}

    @classmethod
    def from_yaml(cls, path: str) -> "SaturationDetector":
        with open(path, encoding="utf-8") as stream:
            config = yaml.safe_load(stream) or {}
        section = config.get("saturation", {})
        if not isinstance(section, Mapping):
            raise ValueError("saturation config must be a mapping")
        defaults = section.get("defaults", {})
        if not isinstance(defaults, Mapping):
            raise ValueError("saturation.defaults must be a mapping")
        services = section.get("services", {})
        if not isinstance(services, Mapping):
            raise ValueError("saturation.services must be a mapping")
        allowed = {"slo_ms", "cpu_limit", "queue_limit", "error_limit"}
        normalized = {str(name): {key: float(value) for key, value in limits.items() if key in allowed}
                      for name, limits in services.items() if isinstance(limits, Mapping)}
        return cls(**{key: float(value) for key, value in defaults.items() if key in allowed},
                   windows=int(section.get("windows", 3)),
                   max_age_seconds=float(section.get("max_age_seconds", 30)),
                   service_limits=normalized)

    def observe(self, service: str, values: Mapping[str, Any], observed_at: datetime,
                timestamps: Mapping[str, datetime] | None = None) -> dict[str, Any]:
        limits = {**self.defaults, **self.service_limits.get(service, {})}
        normalized = {"rps": "rps", "requests_per_second": "rps", "cpu": "cpu_usage",
                      "cpu_usage_percent": "cpu_usage", "p99_latency": "p99_latency_ms",
                      "latency_p99_ms": "p99_latency_ms", "latency": "p99_latency_ms",
                      "latency_ms": "p99_latency_ms", "queue": "queue_depth"}
        current: dict[str, float] = {}
        stale = []
        for raw, raw_value in values.items():
            name = normalized.get(raw.strip().lower(), raw.strip().lower())
            if name not in self.REQUIRED:
                continue
            try:
                value = float(raw_value)
            except (TypeError, ValueError):
                continue
            if not math.isfinite(value):
                continue
            ts = (timestamps or {}).get(name, (timestamps or {}).get(raw.strip().lower(), observed_at))
            if (observed_at - ts).total_seconds() > self.max_age_seconds or ts > observed_at:
                stale.append(name)
                continue
            current[name] = value
        missing = sorted(set(self.REQUIRED) - set(current))
        if missing:
            evidence = [{"metric": name, "value": None, "threshold": None, "status": "missing"}
                        for name in missing]
            evidence.extend({"metric": name, "value": None, "threshold": None, "status": "stale"}
                            for name in sorted(set(stale)))
            return {"service_id": service, "status": "UNKNOWN", "windows": 0,
                    "score": 0.0, "severity": "unknown", "observed_at": observed_at.isoformat(),
                    "missing_signals": missing, "stale_signals": sorted(set(stale)),
                    "values": current, "evidence": evidence}

        bucket = int(observed_at.timestamp() // 10)
        if self._last_bucket.get(service) == bucket and service in self._last_result:
            return self._last_result[service]
        history = self._history[service]
        queue_rising = bool(history and current["queue_depth"] > history[-1]["queue_depth"])
        pressure = current["cpu_usage"] > limits["cpu_limit"] and (
            queue_rising or current["queue_depth"] > limits["queue_limit"])
        hurting = current["p99_latency_ms"] > limits["slo_ms"] or current["error_rate"] > limits["error_limit"]
        current["_pressure"] = float(pressure)
        current["_hurting"] = float(hurting)
        history.append(current)
        consecutive = 0
        for window in reversed(history):
            w_hurt = bool(window.get("_hurting", False))
            w_pressure = bool(window.get("_pressure", False))
            if w_hurt and w_pressure:
                consecutive += 1
            else:
                break
        hurt_count = 0
        for window in reversed(history):
            if window.get("_hurting", False):
                hurt_count += 1
            else:
                break
        status = "SATURATION" if consecutive >= self.windows else (
            "DEGRADED_UNKNOWN_CAUSE" if hurt_count >= self.windows else "HEALTHY")
        shown = {key: value for key, value in current.items() if not key.startswith("_")}
        evidence = [{"metric": name, "value": shown[name], "threshold": limits[limit] if name != "rps" else None,
                     "unit": unit, "status": "observed"}
                    for name, limit, unit in (("rps", "slo_ms", "requests/second"),
                                              ("cpu_usage", "cpu_limit", "percent"),
                                              ("p99_latency_ms", "slo_ms", "ms"),
                                              ("error_rate", "error_limit", "ratio"),
                                              ("queue_depth", "queue_limit", "items"))]
        result = {"service_id": service, "status": status, "windows": consecutive if pressure else hurt_count,
                "score": 1.0 if status == "SATURATION" else 0.0,
                "severity": "critical" if status == "SATURATION" else "warning" if status == "DEGRADED_UNKNOWN_CAUSE" else "nominal",
                "observed_at": observed_at.isoformat(), "values": shown, "evidence": evidence,
                "details": {"limits": limits, "queue_rising": queue_rising,
                             "hurting": hurting, "pressure": pressure,
                             "rps_recorded_only": current["rps"]}}
        self._last_bucket[service] = bucket
        self._last_result[service] = result
        return result
