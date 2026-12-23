"""Protocol / CSV equivalence checks against recorded BLE notifications."""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from trajviz.protocol import CSV_FIELDS, parse_packet  # noqa: E402

SKIP_FIELDS = {"host_iso", "battery_pct"}


class ProtocolEquivalenceTest(unittest.TestCase):
    def test_raw_notifications_reparse_to_logged_csv(self):
        for session in ("rpm_20261220_141912", "rpm_20261220_142108"):
            base = ROOT / "rpm_logs" / session
            with (base / "imu_data.csv").open(encoding="utf-8-sig", newline="") as handle:
                rows = list(csv.DictReader(handle))
            raw_rows = [
                json.loads(line)
                for line in (base / "raw_frames.jsonl").read_text(encoding="utf-8").splitlines()
                if line.strip()
            ]
            self.assertEqual(len(rows), len(raw_rows), session)
            for raw, logged in zip(raw_rows, rows):
                parsed = parse_packet(bytearray.fromhex(raw["hex"]), raw["frame_idx"], raw["t_mono_s"], None)
                self.assertEqual(str(parsed["frame_idx"]), logged["frame_idx"])
                for key in CSV_FIELDS:
                    if key in SKIP_FIELDS:
                        continue
                    expected = logged[key]
                    actual = parsed[key]
                    if expected == "":
                        self.assertEqual(actual, "", f"{session} frame {raw['frame_idx']} field {key}")
                    elif isinstance(actual, (int, float)) and not isinstance(actual, bool):
                        self.assertTrue(
                            math.isclose(float(actual), float(expected), rel_tol=1e-10, abs_tol=1e-9),
                            f"{session} frame {raw['frame_idx']} field {key}: {actual} != {expected}",
                        )
                    else:
                        self.assertEqual(str(actual), str(expected), f"{session} frame {raw['frame_idx']} field {key}")

    def test_non_0x11_fragment_is_counted_not_parsed(self):
        row = parse_packet(bytearray(b"\x00"), 7, 1.25, 88)
        self.assertEqual(row["ctl_hex"], "NON_0X11")
        self.assertEqual(row["pkt_len"], 1)
        self.assertEqual(row["tail_len"], 1)
        self.assertEqual(row["aX"], "")


if __name__ == "__main__":
    unittest.main()
