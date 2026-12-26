import os
import sys
import unittest
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../python-ml")))
from detection.service_detector import ServiceDetector, SignalRule, group_metric_points


class TestServiceDetector(unittest.TestCase):
    def setUp(self):
        self.detector = ServiceDetector(min_baseline_samples=4, history_limit=8)
        self.start = datetime(2026, 1, 1, tzinfo=timezone.utc)

    def test_cold_start_uses_only_configured_threshold_evidence(self):
        result = self.detector.observe("svc-a", {"cpu_usage": 95}, self.start, window_seconds=10)
        self.assertEqual(result["status"], "scored")
        self.assertEqual(result["severity"], "info")
        self.assertEqual(result["evidence"][0]["method"], "threshold")
        self.assertEqual(result["evidence"][0]["baseline_samples"], 0)
        self.assertNotIn("error_rate", result["signals_observed"])

    def test_rolling_baseline_detects_a_shift_without_service_specific_models(self):
        for i, value in enumerate((48, 49, 50, 51)):
            self.detector.observe("svc-a", {"latency_ms": value}, self.start + timedelta(seconds=i))
        result = self.detector.observe("svc-a", {"latency_ms": 56}, self.start + timedelta(seconds=4))
        self.assertEqual(result["severity"], "info")
        self.assertEqual(result["evidence"][0]["method"], "threshold+rolling_mad")
        self.assertEqual(result["evidence"][0]["baseline_samples"], 4)

    def test_flagged_observations_do_not_poison_rolling_baseline(self):
        for i, value in enumerate((40, 42, 39, 41)):
            self.detector.observe("svc-a", {"latency_ms": value}, self.start + timedelta(seconds=i))
        flagged = self.detector.observe("svc-a", {"latency_ms": 600}, self.start + timedelta(seconds=4))
        after = self.detector.observe("svc-a", {"latency_ms": 100}, self.start + timedelta(seconds=5))
        self.assertTrue(flagged["evidence"])
        self.assertEqual(after["evidence"][0]["baseline_samples"], 4)

    def test_service_histories_are_isolated(self):
        for i in range(4):
            self.detector.observe("svc-a", {"latency_ms": 40}, self.start + timedelta(seconds=i))
        result = self.detector.observe("svc-b", {"latency_ms": 350}, self.start + timedelta(seconds=5))
        self.assertEqual(result["evidence"][0]["baseline_samples"], 0)

    def test_invalid_values_and_unknown_features_are_not_scored(self):
        result = self.detector.observe(
            "svc-a", {"cpu_usage": float("nan"), "custom_signal": 100}, self.start
        )
        self.assertEqual(result["status"], "insufficient_data")
        self.assertEqual(result["evidence"], [])

    def test_grouping_rejects_invalid_points(self):
        grouped = group_metric_points([
            {"service_id": "svc-a", "metric_name": "cpu_usage", "value": 20},
            {"service_id": "svc-a", "metric_name": "memory_usage", "value": "bad"},
            {"service_id": "", "metric_name": "cpu_usage", "value": 10},
        ])
        self.assertEqual(grouped, {"svc-a": {"cpu_usage": 20.0}})

    def test_grouping_uses_latest_timestamp_for_duplicate_signal(self):
        grouped = group_metric_points([
            {"service_id": "svc-a", "metric_name": "cpu_usage", "value": 80, "timestamp_unix_nano": 20},
            {"service_id": "svc-a", "metric_name": "cpu_usage", "value": 10, "timestamp_unix_nano": 10},
        ])
        self.assertEqual(grouped, {"svc-a": {"cpu_usage": 80.0}})

    def test_yaml_thresholds_support_low_direction_at_cold_start(self):
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as tmp:
            config = Path(tmp) / "rules.yaml"
            config.write_text(
                "min_baseline_samples: 4\nsignals:\n  healthy_workers:\n    threshold: 2\n    direction: low\n    unit: workers\n",
                encoding="utf-8",
            )
            result = ServiceDetector.from_yaml(config).observe("arbitrary", {"healthy_workers": 1}, self.start)
        self.assertEqual(result["status"], "scored")
        self.assertEqual(result["severity"], "info")
        self.assertEqual(result["evidence"][0]["threshold"], 2.0)

    def test_yaml_thresholds_reject_invalid_direction(self):
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as tmp:
            config = Path(tmp) / "rules.yaml"
            config.write_text("signals:\n  cpu_usage:\n    threshold: 10\n    direction: sideways\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                ServiceDetector.from_yaml(config)

    def test_service_name_slo_overrides_global_threshold(self):
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as tmp:
            config = Path(tmp) / "rules.yaml"
            config.write_text(
                "signals:\n  latency_ms:\n    threshold: 300\n    direction: high\n"
                "services:\n  api-one:\n    signals:\n      latency_ms:\n        threshold: 100\n        direction: high\n        unit: ms\n",
                encoding="utf-8",
            )
            detector = ServiceDetector.from_yaml(config)
            overridden = detector.observe("api-one", {"latency_ms": 150}, self.start)
            defaulted = detector.observe("api-two", {"latency_ms": 150}, self.start)
        self.assertEqual(overridden["evidence"][0]["threshold"], 100)
        self.assertEqual(defaulted["evidence"], [])

    def test_three_new_breaches_are_warning_and_repeated_sample_does_not_advance(self):
        first = self.detector.observe("svc", {"latency_ms": 400}, self.start)
        repeated = self.detector.observe("svc", {"latency_ms": 400}, self.start)
        second = self.detector.observe("svc", {"latency_ms": 400}, self.start + timedelta(seconds=1))
        third = self.detector.observe("svc", {"latency_ms": 400}, self.start + timedelta(seconds=2))
        self.assertEqual(first["severity"], "info")
        self.assertLess(first["score"], 0.5)
        self.assertEqual(repeated["breach_streaks"]["latency_ms"], 1)
        self.assertEqual(second["severity"], "info")
        self.assertEqual(third["severity"], "warning")

    def test_impact_and_resource_sustained_is_critical(self):
        result = None
        for i in range(3):
            result = self.detector.observe("svc", {"latency_ms": 700, "cpu_usage": 95}, self.start + timedelta(seconds=i))
        assert result is not None
        self.assertEqual(result["severity"], "critical")

    def test_memory_leak_warning_requires_trend_and_support_and_estimates_limit(self):
        detector = ServiceDetector(
            rules={"memory_usage": SignalRule(95, unit="percent"),
                   "p95_latency_ms": SignalRule(100, unit="ms")},
            memory_leak_min_points=20, memory_leak_support_signals=["p95_latency_ms"],
        )
        result = None
        for i in range(20):
            result = detector.observe("worker", {"memory_usage": 40 + i * 1.2,
                                                    "p95_latency_ms": 120 if i == 19 else 50},
                                      self.start + timedelta(seconds=i))
        assert result is not None
        warning = result["memory_leak"]
        self.assertEqual(warning["status"], "warning")
        self.assertGreaterEqual(warning["increase"], 20)
        self.assertGreaterEqual(warning["r_squared"], 0.8)
        self.assertEqual(warning["supporting_signals"], ["latency_ms"])
        self.assertGreater(warning["estimated_time_to_limit_seconds"], 0)

    def test_memory_leak_detector_ignores_gc_like_fluctuation_and_unsupported_rise(self):
        detector = ServiceDetector(rules={"memory_usage": SignalRule(95), "p95_latency_ms": SignalRule(100)},
                                   memory_leak_support_signals=["p95_latency_ms"])
        gc = None
        for i in range(20):
            gc = detector.observe("gc-worker", {"memory_usage": 50 + (i % 2) * 5, "p95_latency_ms": 50},
                                  self.start + timedelta(seconds=i))
        assert gc is not None
        self.assertNotIn("memory_leak", gc)
        rise = None
        for i in range(20):
            rise = detector.observe("quiet-worker", {"memory_usage": 40 + i * 1.2, "p95_latency_ms": 50},
                                    self.start + timedelta(seconds=i))
        assert rise is not None
        self.assertEqual(rise["memory_leak"]["status"], "info")
        self.assertEqual(rise["memory_leak"]["supporting_signals"], [])

    def test_slow_configurable_leak_warns_before_limit_and_warmup_without_support_is_info(self):
        detector = ServiceDetector(rules={"memory_usage": SignalRule(90), "p95_latency_ms": SignalRule(300)},
                                   memory_leak_support_signals=["p95_latency_ms"], memory_leak_history_limit=1200)
        result = None
        for i in range(1000):
            memory = 35 + 0.03 * (2 * i)
            latency = 20 + 0.004 * i
            result = detector.observe("slow-demo", {"memory_usage": memory, "p95_latency_ms": latency},
                                      self.start + timedelta(seconds=2 * i))
            if result.get("memory_leak", {}).get("status") == "warning":
                break
        assert result is not None
        self.assertEqual(result["memory_leak"]["status"], "warning")
        self.assertLess(result["memory_leak"]["limit"], 90.1)
        self.assertLess(result["memory_leak"]["estimated_time_to_limit_seconds"], 1200)
        self.assertGreater(result["memory_leak"]["estimated_time_to_limit_seconds"], 0)

        warmup = ServiceDetector(rules={"memory_usage": SignalRule(90), "p95_latency_ms": SignalRule(300)},
                                 memory_leak_support_signals=["p95_latency_ms"])
        warmup_result = None
        for i in range(20):
            warmup_result = warmup.observe("warmup-demo", {"memory_usage": 30 + 1.2 * i, "p95_latency_ms": 20},
                                           self.start + timedelta(seconds=i))
        assert warmup_result is not None
        self.assertEqual(warmup_result["memory_leak"]["status"], "info")

    def test_memory_alias_from_gateway_enters_leak_trend(self):
        detector = ServiceDetector(rules={"memory_usage": SignalRule(90), "latency_ms": SignalRule(300)},
                                   memory_leak_support_signals=["latency_ms"], memory_leak_history_limit=1200)
        result = None
        for i in range(20):
            result = detector.observe("gateway-shape", {"memory": 40 + 1.2 * i, "latency": 20 + 0.2 * i},
                                      self.start + timedelta(seconds=i))
        assert result is not None
        self.assertEqual(result["memory_leak"]["status"], "warning")

    def test_evaluate_window_is_stateless_per_window_evidence_only(self):
        first = self.detector.evaluate_window("svc-stateless", {"latency_ms": 400}, self.start)
        second = self.detector.evaluate_window("svc-stateless", {"latency_ms": 400}, self.start + timedelta(seconds=1))
        third = self.detector.evaluate_window("svc-stateless", {"latency_ms": 400}, self.start + timedelta(seconds=2))
        self.assertTrue(first["breached"])
        self.assertTrue(second["breached"])
        self.assertTrue(third["breached"])
        self.assertNotIn("breach_streaks", third)
        self.assertNotIn("anomaly_onset", third)
        self.assertEqual(third["status"], "scored")

    def test_evaluate_window_builds_baseline_and_computes_rolling_mad(self):
        detector = ServiceDetector(rules={"latency_ms": SignalRule(300)}, min_baseline_samples=8, robust_z_threshold=4.0)
        for i in range(8):
            res = detector.evaluate_window(
                "svc-mad",
                {"latency_ms": 20.0 + (i % 3)},
                self.start + timedelta(seconds=i),
            )
            self.assertFalse(res["breached"])
            self.assertEqual(res["status"], "scored")

        spike = detector.evaluate_window("svc-mad", {"latency_ms": 120.0}, self.start + timedelta(seconds=8))
        self.assertTrue(spike["breached"])
        self.assertEqual(spike["evidence"][0]["method"], "threshold+rolling_mad")
        self.assertGreaterEqual(spike["evidence"][0]["robust_z"], 4.0)


if __name__ == "__main__":
    unittest.main()
