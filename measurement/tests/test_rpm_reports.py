"""RPM vector-sphere metrics and evaluation-report tests."""

from __future__ import annotations

import csv
import math
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from trajviz.reports import analyze_session, analyze_sessions  # noqa: E402
from trajviz.rpm import RpmEngine  # noqa: E402

GRAVITY = 9.80665
SAMPLE = ROOT / "rpm_logs/rpm_20261220_142108/imu_data.csv"


def feed(
    engine: RpmEngine,
    count: int,
    *,
    rate_hz: float = 100.0,
    a_body=(0.0, 0.0, GRAVITY),
    gyro_norm: float = 0.0,
    gyro_world=(0.0, 0.0, 0.0),
    gyro_cycle=None,
    start_t: float = 0.0,
):
    for index in range(count):
        world = gyro_world
        value = gyro_norm
        if gyro_cycle is not None:
            world = gyro_cycle[index % len(gyro_cycle)]
            value = math.sqrt(sum(component * component for component in world))
        engine.add_sample(
            start_t + index / rate_hz,
            a_body(index) if callable(a_body) else a_body,
            value,
            world,
        )


class RpmEngineTest(unittest.TestCase):
    def test_residual_gravity_and_coverage_for_constant_vector(self):
        engine = RpmEngine(window_s=10.0)
        feed(engine, 100)
        snapshot = engine.snapshot()
        window = snapshot["window"]
        session = snapshot["session"]
        self.assertAlmostEqual(session["residual_g_norm"], GRAVITY, places=4)
        self.assertAlmostEqual(session["residual_g_ratio"], 1.0, places=4)
        self.assertAlmostEqual(session["abs_A_mean"], GRAVITY, places=4)
        self.assertAlmostEqual(window["residual_g_norm"], GRAVITY, places=4)
        self.assertEqual(session["samples"], 100)
        self.assertEqual(window["samples"], 100)
        self.assertEqual(session["regime"], "idle")
        self.assertGreater(session["coverage_pct"], 0.0)
        self.assertLess(session["coverage_pct"], 5.0)
        self.assertEqual(len(snapshot["heatmap"]["counts"]), 18 * 36)
        self.assertGreater(sum(1 for count in snapshot["heatmap"]["counts"] if count), 0)

    def test_opposite_vectors_cancel_residual_gravity(self):
        engine = RpmEngine(window_s=10.0)
        feed(engine, 100, a_body=lambda index: (0.0, 0.0, GRAVITY if index % 2 == 0 else -GRAVITY))
        snapshot = engine.snapshot()
        self.assertLess(snapshot["session"]["residual_g_norm"], 1e-3)
        self.assertLess(snapshot["window"]["residual_g_norm"], 1e-3)
        self.assertGreater(snapshot["session"]["coverage_pct"], 0.0)
        self.assertEqual(snapshot["session"]["regime"], "idle")

    def test_regime_thresholds_match_the_world_gyro_second_moment(self):
        cases = [
            ("idle", None),
            ("single_axis", [(0.0, 0.0, 100.0)]),
            ("dual_axis", [(100.0, 0.0, 0.0), (0.0, 100.0, 0.0)]),
            ("three_axis", [(100.0, 0.0, 0.0), (0.0, 100.0, 0.0), (0.0, 0.0, 100.0)]),
        ]
        for regime, cycle in cases:
            engine = RpmEngine(window_s=10.0)
            feed(engine, 30, gyro_cycle=cycle)
            snapshot = engine.snapshot()
            self.assertEqual(snapshot["window"]["regime"], regime)
            self.assertEqual(snapshot["session"]["regime"], regime)

    def test_gyro_statistics_and_rolling_window_bound(self):
        engine = RpmEngine(window_s=10.0)
        for index in range(1500):
            engine.add_sample(
                index / 100.0,
                (0.0, 0.0, GRAVITY),
                100.0 if index >= 1350 else 10.0,
                (0.0, 0.0, 100.0 if index >= 1350 else 10.0),
            )
        snapshot = engine.snapshot()
        window = snapshot["window"]
        session = snapshot["session"]
        self.assertEqual(session["samples"], 1500)
        self.assertAlmostEqual(session["gyro_mean_dps"], 19.0, places=2)
        self.assertAlmostEqual(session["gyro_max_dps"], 100.0, places=2)
        self.assertGreaterEqual(session["gyro_p95_dps"], 96.0)
        self.assertLessEqual(session["gyro_p95_dps"], 104.0)
        self.assertEqual(window["samples"], 1001)
        self.assertGreaterEqual(session["coverage_pct"], window["coverage_pct"])
        self.assertTrue(math.isfinite(window["residual_g_norm"]))


def sample_row():
    with SAMPLE.open(encoding="utf-8-sig", newline="") as handle:
        return next(csv.DictReader(handle))


def write_session(folder: Path, rows: list[dict]) -> Path:
    path = folder / "imu_data.csv"
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    return path


def synthetic_rows(rate_hz: float = 100.0, seconds: float = 3.0):
    base = sample_row()
    rows = []
    total = int(rate_hz * seconds)
    for index in range(total):
        row = dict(base)
        row["t_mono_s"] = f"{index / rate_hz:.6f}"
        row["dev_ms"] = str(index * int(1000 / rate_hz))
        row["frame_idx"] = str(index)
        row["ctl_hex"] = "0x0fff"
        row["AX"], row["AY"], row["AZ"] = "0", "0", f"{GRAVITY:.5f}"
        row["gX"], row["gY"], row["gZ"] = "0", "0", "0"
        row["q_w"], row["q_x"], row["q_y"], row["q_z"] = "1", "0", "0", "0"
        rows.append(row)
    # One deliberately fragmented row must not enter the RPM metrics.
    invalid = dict(rows[len(rows) // 2])
    invalid["ctl_hex"] = "NON_0X11"
    rows.insert(len(rows) // 2, invalid)
    return rows


class ReportAnalysisTest(unittest.TestCase):
    def test_whole_run_and_fixed_segments_use_the_streaming_engine(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / "run_x"
            folder.mkdir()
            path = write_session(folder, synthetic_rows(rate_hz=100.0, seconds=3.0))
            entry = {"id": "run_x/imu_data.csv", "label": "run_x", "rate_hz": 100.0}
            result = analyze_session(path, entry, segment_s=1.0)
            rows = result["rows"]
            self.assertEqual(result["valid_frames"], 300)
            self.assertEqual(result["invalid_frames"], 1)
            self.assertEqual([row["scope"] for row in rows], ["run", "segment", "segment", "segment"])
            self.assertEqual([row["segment_index"] for row in rows], [None, 0, 1, 2])
            self.assertEqual(len({row["row_id"] for row in rows}), 4)
            run = rows[0]
            self.assertAlmostEqual(run["residual_g_norm"], GRAVITY, places=3)
            self.assertAlmostEqual(run["coverage_pct"], 0.0, delta=1.0)
            self.assertEqual(run["mode"], "rpm")
            self.assertEqual(run["samples"], 300)
            self.assertEqual(run["rate_expected_hz"], 100.0)
            self.assertGreater(run["rate_actual_hz"], 95.0)
            self.assertEqual(run["regime"], "idle")
            for segment in rows[1:]:
                self.assertEqual(segment["session_id"], entry["id"])
                self.assertEqual(segment["mode"], "rpm")
                self.assertAlmostEqual(segment["duration_s"], 1.0, delta=0.02)

    def test_analyze_sessions_keeps_working_when_one_csv_is_missing(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp) / "run_x"
            folder.mkdir()
            path = write_session(folder, synthetic_rows(rate_hz=100.0, seconds=1.0))
            entries = [
                {"id": "run_x/imu_data.csv", "label": "run_x", "path": str(path), "rate_hz": 100.0},
                {"id": "missing/imu_data.csv", "label": "missing", "path": str(Path(temp) / "missing.csv"), "rate_hz": 100.0},
            ]
            result = analyze_sessions(entries, segment_s=30.0)
            self.assertGreaterEqual(len(result["rows"]), 1)
            self.assertEqual(len(result["errors"]), 1)
            self.assertEqual(result["errors"][0]["session_id"], "missing/imu_data.csv")
            self.assertTrue(result["errors"][0]["error"])


if __name__ == "__main__":
    unittest.main()
