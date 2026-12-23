import os
import sys
import unittest

import networkx as nx

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../python-ml")))
from recovery_planner.plan_builder import RecoveryPlanBuilder


class TestDetectionDecisionPlan(unittest.TestCase):
    def setUp(self):
        self.builder = RecoveryPlanBuilder()
        self.graph = nx.DiGraph()
        self.graph.add_node("checkout", replicas=3, max_replicas=4)
        self.detection = {
            "service_id": "checkout", "status": "SATURATION", "windows": 3,
            "evidence": [
                {"metric": "p99_latency_ms", "value": 800, "threshold": 500, "unit": "ms"},
                {"metric": "cpu_usage", "value": 90, "threshold": 85, "unit": "percent"},
            ],
        }

    def test_saturation_proposes_one_approved_scale_up_with_evidence_and_cap(self):
        plan = self.builder.build_detection_plan(self.detection, self.graph)
        self.assertIsNotNone(plan)
        self.assertEqual(plan["status"], "pending_approval")
        self.assertTrue(plan["risk"]["requires_approval"])
        action = plan["actions"][0]
        self.assertEqual(action["action_type"], "SCALE_UP")
        self.assertEqual(action["parameters"]["replicas"], 4)
        self.assertEqual(action["parameters"]["replica_increment"], 1)
        self.assertIn("consecutive_windows", [item["metric"] for item in action["evidence"]])

    def test_at_replica_cap_has_no_action(self):
        self.graph.nodes["checkout"].update(replicas=4, max_replicas=4)
        self.assertIsNone(self.builder.build_detection_plan(self.detection, self.graph))

    def test_unknown_degraded_and_unmatched_states_have_no_action(self):
        for status in ("UNKNOWN", "DEGRADED_UNKNOWN_CAUSE", "HEALTHY", "UNMATCHED"):
            with self.subTest(status=status):
                detection = {**self.detection, "status": status}
                self.assertIsNone(self.builder.build_detection_plan(detection, self.graph))


if __name__ == "__main__":
    unittest.main()
