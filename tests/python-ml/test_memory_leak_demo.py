import sys
import unittest
from pathlib import Path

DEMO_DIR = Path(__file__).resolve().parents[2] / "examples" / "memory-leak"
sys.path.insert(0, str(DEMO_DIR))

from server import effective_leak_rate


class MemoryLeakDemoTests(unittest.TestCase):
    def test_configured_rate_is_capped_to_ten_minute_minimum(self):
        self.assertAlmostEqual(effective_leak_rate(35, 90, 0.2, 600), 55 / 600)

    def test_slow_configured_rate_is_preserved(self):
        self.assertAlmostEqual(effective_leak_rate(35, 90, 0.03, 600), 0.03)

    def test_invalid_limit_and_rate_are_rejected(self):
        with self.assertRaises(ValueError):
            effective_leak_rate(90, 90, 0.03, 600)
        with self.assertRaises(ValueError):
            effective_leak_rate(35, 90, 0, 600)


if __name__ == "__main__":
    unittest.main()
