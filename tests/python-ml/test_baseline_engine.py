import os
import sys
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../python-ml")))
from serving.baseline_engine import PredictionEngine


class TestBaselineEngine(unittest.TestCase):
    def setUp(self):
        self.engine = PredictionEngine()

    def test_missing_telemetry_is_not_reported_as_anomaly(self):
        result = self.engine.predict({
            "node_ids": ["svc-a"],
            "snapshot": {"nodes": [{"id": "svc-a", "metrics": {}}], "edges": []},
        })
        self.assertEqual(result["engine"], "baseline")
        self.assertEqual(result["failure_predictions"], [])
        self.assertEqual(result["root_causes"], [])
        self.assertIsNone(result["recovery_plan"])

    def test_single_metric_symptom_is_unknown_without_required_signals(self):
        engine = PredictionEngine()
        result = engine.predict({
            "node_ids": ["caller", "dependency"],
            "snapshot": {
                "nodes": [
                    {"id": "caller", "metrics": {"error_rate": 0.01}},
                    {"id": "dependency", "metrics": {"error_rate": 0.20}},
                ],
                "edges": [{"source": "caller", "target": "dependency", "relationship": "calls"}],
            },
        })
        self.assertEqual(result["engine"], "baseline")
        self.assertEqual(result["root_causes"], [])
        self.assertEqual(result["recovery_plan"], None)
        self.assertEqual(result["detections"]["dependency"]["status"], "UNKNOWN")

    def test_bfs_impact_is_potential_not_a_failure_assertion(self):
        impact = PredictionEngine._blast_radius(
            __import__("networkx").DiGraph([("a", "b"), ("b", "c"), ("x", "c")]), ["a"]
        )
        self.assertEqual([item["path_nodes"] for item in impact], [["a", "b"], ["a", "b", "c"]])
        self.assertTrue(all(item["potential_impact"] for item in impact))
        self.assertTrue(all(item["propagation_risk"] == 0 for item in impact))

    def test_eta_rising_flat_falling_and_insufficient_series(self):
        with patch.dict(os.environ, {"AEGIS_ENGINE": "baseline"}):
            engine = PredictionEngine()
            base_ns = 1_700_000_000_000_000_000
            # Rising cpu_usage: 50, 55, 60, 65, 70 at 10s intervals -> slope = 0.5/s, threshold=85 -> ETA ~30s
            rising_points = [
                {"service_id": "svc-rising", "metric_name": "cpu_usage", "value": 50.0 + 5.0 * i, "timestamp_unix_nano": base_ns + i * 10_000_000_000}
                for i in range(5)
            ]
            # Flat cpu_usage: 50, 50, 50, 50 -> ETA = -1
            flat_points = [
                {"service_id": "svc-flat", "metric_name": "cpu_usage", "value": 50.0, "timestamp_unix_nano": base_ns + i * 10_000_000_000}
                for i in range(4)
            ]
            # Falling cpu_usage: 80, 75, 70, 65 -> ETA = -1
            falling_points = [
                {"service_id": "svc-falling", "metric_name": "cpu_usage", "value": 80.0 - 5.0 * i, "timestamp_unix_nano": base_ns + i * 10_000_000_000}
                for i in range(4)
            ]
            # Too few points (2 points) -> ETA = -1
            short_points = [
                {"service_id": "svc-short", "metric_name": "cpu_usage", "value": 60.0 + 10.0 * i, "timestamp_unix_nano": base_ns + i * 10_000_000_000}
                for i in range(2)
            ]
            result = engine.predict(
                {
                    "node_ids": ["svc-rising", "svc-flat", "svc-falling", "svc-short"],
                    "snapshot": {"nodes": [], "edges": []},
                },
                telemetry_batch={"metrics": rising_points + flat_points + falling_points + short_points},
            )
            preds = {fp["node_id"]: fp for fp in result["failure_predictions"]}
            self.assertEqual(preds["svc-rising"]["estimated_time_to_failure_sec"], 30)
            self.assertGreater(preds["svc-rising"]["confidence"], 0.4)
            self.assertEqual(preds["svc-flat"]["estimated_time_to_failure_sec"], -1)
            self.assertEqual(preds["svc-flat"]["confidence"], 0.0)
            self.assertEqual(preds["svc-falling"]["estimated_time_to_failure_sec"], -1)
            self.assertEqual(preds["svc-falling"]["confidence"], 0.0)
            self.assertEqual(preds["svc-short"]["estimated_time_to_failure_sec"], -1)
            self.assertEqual(preds["svc-short"]["confidence"], 0.0)


if __name__ == "__main__":
    unittest.main()
