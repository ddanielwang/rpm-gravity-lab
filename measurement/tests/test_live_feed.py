"""Queue / subscriber behavior that can be tested without BLE hardware."""

from __future__ import annotations

import csv
import json
from pathlib import Path
import queue
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from trajviz.live import LiveFeed, LiveSettings  # noqa: E402
from trajviz.replay import SessionCatalog  # noqa: E402


def sample_row(valid=True):
    # One complete row is enough for catalog tests; only t/ctl/dev are read.
    with (ROOT / "rpm_logs/rpm_20261220_142108/imu_data.csv").open(encoding="utf-8-sig", newline="") as handle:
        row = next(csv.DictReader(handle))
    if not valid:
        row = dict(row)
        row["ctl_hex"] = "NON_0X11"
    return row


class LiveFeedWithoutBleTest(unittest.TestCase):
    def test_disabled_feed_does_not_start_ble_source(self):
        feed = LiveFeed(LiveSettings(use_ble=False))
        try:
            snapshot = feed.snapshot()
            self.assertEqual(snapshot["status_code"], "disabled")
            self.assertFalse(snapshot["ble"]["enabled"])
            token, q = feed.subscribe()
            self.assertTrue(isinstance(q, queue.Queue))
            self.assertIsNone(feed.source)
            self.assertEqual(feed.snapshot()["stream"]["subscribers"], 1)
            feed.unsubscribe(token)
            self.assertEqual(feed.snapshot()["stream"]["subscribers"], 0)
        finally:
            feed.shutdown()

    def test_begin_session_discards_stale_frames(self):
        feed = LiveFeed(LiveSettings(use_ble=False))
        try:
            token, q = feed.subscribe()
            feed.publish_frame({"seq": 1, "session_id": 1})
            self.assertEqual(q.qsize(), 1)
            session_id = feed.begin_session({"seq": 0})
            self.assertEqual(session_id, 1)
            self.assertTrue(q.empty())
            feed.publish_frame({"seq": 1, "session_id": 1})
            self.assertEqual(q.qsize(), 1)
        finally:
            feed.shutdown()


class SessionCatalogTest(unittest.TestCase):
    def test_public_payload_never_exposes_host_path(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            folder = root / "run_x"
            folder.mkdir()
            rows = [sample_row(), sample_row(valid=False)]
            csv_path = folder / "imu_data.csv"
            with csv_path.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=list(rows[0].keys()))
                writer.writeheader()
                writer.writerows(rows)
            (folder / "session_meta.json").write_text(json.dumps({"rate": 60}), encoding="utf-8")

            catalog = SessionCatalog(root, refresh_interval_s=100.0)
            payload = catalog.payload(force=True)
            self.assertEqual(payload["default_id"], "run_x/imu_data.csv")
            entry = payload["sessions"][0]
            self.assertNotIn("path", entry)
            self.assertEqual(entry["rate_hz"], 60.0)
            self.assertEqual(entry["valid_frames"], 1)
            self.assertEqual(entry["invalid_frames"], 1)
            internal = catalog.get(entry["id"])
            self.assertIn("path", internal)
            self.assertEqual(internal["path"], str(csv_path.resolve()))


if __name__ == "__main__":
    unittest.main()
