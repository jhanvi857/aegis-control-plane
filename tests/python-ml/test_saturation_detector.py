import unittest
from datetime import datetime, timedelta, timezone
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../python-ml")))
from detection.saturation_detector import SaturationDetector


class TestSaturationDetector(unittest.TestCase):
    def setUp(self):
        self.detector = SaturationDetector()
        self.now = datetime(2026, 1, 1, tzinfo=timezone.utc)
        self.normal = {"rps": 20, "cpu_usage": 40, "p99_latency_ms": 100,
                       "error_rate": 0.0, "queue_depth": 1}
        self.overload = {"rps": 100, "cpu_usage": 95, "p99_latency_ms": 800,
                         "error_rate": 0.1, "queue_depth": 20}

    def repeat(self, values):
        return [self.detector.observe("svc", values, self.now + timedelta(seconds=10 * i))["status"]
                for i in range(3)]

    def test_normal_traffic_has_no_incident(self):
        self.assertEqual(self.repeat(self.normal), ["HEALTHY"] * 3)

    def test_high_traffic_with_healthy_service_has_no_incident(self):
        values = {**self.normal, "rps": 10000}
        self.assertEqual(self.repeat(values), ["HEALTHY"] * 3)

    def test_overload_requires_three_windows(self):
        self.assertEqual(self.repeat(self.overload), ["HEALTHY", "HEALTHY", "SATURATION"])

    def test_slow_dependency_without_pressure_is_alert_only(self):
        values = {**self.normal, "p99_latency_ms": 700}
        self.assertEqual(self.repeat(values), ["HEALTHY", "HEALTHY", "DEGRADED_UNKNOWN_CAUSE"])

    def test_missing_metric_is_unknown(self):
        values = dict(self.normal)
        values.pop("rps")
        result = self.detector.observe("svc", values, self.now)
        self.assertEqual(result["status"], "UNKNOWN")
        self.assertIn("rps", result["missing_signals"])

    def test_one_window_spike_does_not_create_incident(self):
        self.detector.observe("svc", self.normal, self.now)
        self.detector.observe("svc", self.overload, self.now + timedelta(seconds=10))
        self.assertEqual(self.detector.observe("svc", self.normal, self.now + timedelta(seconds=20))["status"], "HEALTHY")

    def test_repeated_observation_in_same_ten_second_window_counts_once(self):
        self.detector.observe("svc", self.overload, self.now)
        self.detector.observe("svc", self.overload, self.now + timedelta(seconds=1))
        result = self.detector.observe("svc", self.overload, self.now + timedelta(seconds=2))
        self.assertEqual(result["status"], "HEALTHY")

    def test_stale_required_metric_is_unknown(self):
        timestamps = {"rps": self.now - timedelta(seconds=31)}
        result = self.detector.observe("svc", self.normal, self.now, timestamps)
        self.assertEqual(result["status"], "UNKNOWN")
        self.assertIn("rps", result["stale_signals"])


if __name__ == "__main__":
    unittest.main()
