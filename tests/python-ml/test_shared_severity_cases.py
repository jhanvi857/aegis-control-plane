import os
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

import yaml

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../python-ml")))
from detection.service_detector import ServiceDetector


class TestSharedSeverityCases(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        fixture = Path(__file__).resolve().parents[1] / "fixtures" / "severity_cases.yaml"
        cls.data = yaml.safe_load(fixture.read_text(encoding="utf-8"))
        import tempfile
        cls.tmp = tempfile.TemporaryDirectory()
        cls.config = Path(cls.tmp.name) / "rules.yaml"
        cls.config.write_text(yaml.safe_dump({"signals": cls.data["rules"], "services": cls.data["services"]}), encoding="utf-8")

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_fixture_cases(self):
        for case in self.data["cases"]:
            with self.subTest(case=case["name"]):
                detector = ServiceDetector.from_yaml(self.config)
                result = None
                base = datetime(2026, 1, 1, tzinfo=timezone.utc)
                for index, values in enumerate(case["observations"]):
                    result = detector.observe(case["service"], values, base + timedelta(seconds=index),
                                              data_fresh=not case.get("stale", False),
                                              request_count=case.get("request_count"))
                severity = result["severity"]
                if result["status"] == "insufficient_data":
                    severity = "unknown"
                elif severity == "nominal":
                    severity = "healthy"
                self.assertEqual(severity, case["expected"])


if __name__ == "__main__":
    unittest.main()
