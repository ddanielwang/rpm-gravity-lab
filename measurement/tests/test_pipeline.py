"""Trajectory, ZUPT, quaternion, raw-channel and RPM-pipeline tests."""

from __future__ import annotations

import csv
import math
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from trajviz.pipeline import (  # noqa: E402
    MotionPipeline,
    PipelineConfig,
    normalize_quaternion,
    rotate_by_quaternion,
    to_euler,
)

SAMPLE_60 = ROOT / "rpm_logs/rpm_20261220_141912/imu_data.csv"
SAMPLE_100 = ROOT / "rpm_logs/rpm_20261220_142108/imu_data.csv"


def valid_rows(path: Path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            if row.get("ctl_hex") == "0x0fff":
                yield row


def first_valid_row(path: Path):
    for row in valid_rows(path):
        return row
    raise AssertionError(f"no valid frame in {path}")


def duplicate_row(row, t_abs, dev_ms):
    result = dict(row)
    result["t_mono_s"] = f"{t_abs:.6f}"
    result["dev_ms"] = str(dev_ms)
    return result


class QuaternionTest(unittest.TestCase):
    def test_normalization_and_degenerate_input(self):
        q, norm = normalize_quaternion([2.0, 0.0, 0.0, 0.0])
        self.assertAlmostEqual(norm, 2.0)
        self.assertEqual(q, [1.0, 0.0, 0.0, 0.0])
        q, _ = normalize_quaternion([0.0, 0.0, 0.0, 0.0])
        self.assertIsNone(q)
        self.assertAlmostEqual(sum(v * v for v in normalize_quaternion([0.3, -0.4, 0.5, 0.7])[0]), 1.0)

    def test_device_quaternion_matches_logged_euler_angles(self):
        for path in (SAMPLE_60, SAMPLE_100):
            row = first_valid_row(path)
            q, _ = normalize_quaternion([float(row[k]) for k in ("q_w", "q_x", "q_y", "q_z")])
            roll, pitch, yaw = to_euler(q)
            self.assertAlmostEqual(roll, float(row["angleX"]), delta=0.05)
            self.assertAlmostEqual(pitch, float(row["angleY"]), delta=0.05)
            self.assertAlmostEqual(yaw, float(row["angleZ"]), delta=0.05)

    def test_quaternion_rotation_and_gravity_removal(self):
        row = first_valid_row(SAMPLE_100)
        q, _ = normalize_quaternion([float(row[k]) for k in ("q_w", "q_x", "q_y", "q_z")])
        specific = [float(row[k]) for k in ("AX", "AY", "AZ")]
        world = rotate_by_quaternion(q, specific)
        world[2] -= 9.80665
        # The first sample is nearly motionless, so gravity removal must leave
        # a small residual rather than ~9.8 m/s^2.
        self.assertLess(math.sqrt(sum(v * v for v in world)), 0.35)


class PipelineTest(unittest.TestCase):
    def test_sample_replay_is_finite_and_counts_fragments(self):
        for path, rate, expect_invalid, expect_gap_events in (
            (SAMPLE_60, 60, 8, 14),
            (SAMPLE_100, 100, 4, 1),
        ):
            pipeline = MotionPipeline(PipelineConfig(rate_hz=rate))
            frames = 0
            with path.open(encoding="utf-8-sig", newline="") as handle:
                for row in csv.DictReader(handle):
                    frame = pipeline.observe_row(row)
                    if frame is not None:
                        frames += 1
                        self.assertTrue(all(math.isfinite(v) for v in frame["pos"]))
                        self.assertTrue(all(math.isfinite(v) for v in frame["q"]))
                        self.assertEqual(len(frame["q"]), 4)
            quality = pipeline.quality
            self.assertEqual(frames, quality["valid_frames"])
            self.assertEqual(quality["invalid_frames"], expect_invalid)
            self.assertEqual(quality["gap_events"], expect_gap_events)
            snapshot = pipeline.snapshot()
            self.assertTrue(math.isfinite(snapshot["displacement_m"]))
            self.assertGreater(snapshot["path_length_m"], 0.0)
            self.assertGreater(snapshot["zupt_frames"], 0)
            self.assertEqual(snapshot["quality"]["length_anomalies"], 0)
            self.assertEqual(snapshot["rpm"]["session"]["samples"], frames)
            self.assertEqual(len(snapshot["rpm"]["heatmap"]["counts"]), 18 * 36)
            self.assertTrue(snapshot["last_raw"])

    def test_large_device_time_hole_is_marked_as_drop(self):
        base = first_valid_row(SAMPLE_100)
        pipeline = MotionPipeline(PipelineConfig(rate_hz=100))
        start_t = 1000.0
        dev = 5000
        dropped = 0
        for index in range(20):
            if index == 8:
                dev += 100  # 100 ms hole at 100 Hz -> nine missing frames
                start_t += 0.1
            else:
                start_t += 0.01
                dev += 10
            frame = pipeline.observe_row(duplicate_row(base, start_t, dev))
            self.assertIsNotNone(frame)
            if frame["drop"]:
                dropped += 1
                self.assertEqual(frame["color_state"], "drop")
                self.assertEqual(frame["color"], "#facc15")
                self.assertEqual(frame["gap_missing"], 9)
        self.assertEqual(dropped, 1)
        self.assertEqual(pipeline.quality["gap_events"], 1)
        self.assertEqual(pipeline.quality["missing_packets"], 9)

    def test_stationary_sequence_triggers_zupt_and_holds_velocity(self):
        base = first_valid_row(SAMPLE_100)
        pipeline = MotionPipeline(PipelineConfig(rate_hz=100))
        t = 100.0
        dev = 1000
        zupt_frame = None
        for index in range(40):
            if index:
                t += 0.01
                dev += 10
            frame = pipeline.observe_row(duplicate_row(base, t, dev))
            self.assertIsNotNone(frame)
            if frame["zupt"] and zupt_frame is None:
                zupt_frame = frame
        self.assertIsNotNone(zupt_frame)
        self.assertEqual(pipeline.snapshot()["velocity"], [0.0, 0.0, 0.0])
        self.assertLess(pipeline.snapshot()["path_length_m"], 0.05)

    def test_all_raw_columns_and_unknown_fields_are_preserved(self):
        base = first_valid_row(SAMPLE_100)
        row = dict(base)
        row["custom_text"] = "keep-me"
        row["custom_number"] = "42.5"
        row["AX"] = "1.25"
        pipeline = MotionPipeline(PipelineConfig(rate_hz=100))
        frame = pipeline.observe_row(row)
        self.assertIsNotNone(frame)
        raw = frame["raw"]
        for key in base:
            self.assertIn(key, raw)
        self.assertEqual(raw["custom_text"], "keep-me")
        self.assertEqual(raw["custom_number"], 42.5)
        self.assertEqual(raw["AX"], 1.25)
        self.assertEqual(raw["walking"], int(float(base["walking"])))
        self.assertEqual(raw["running"], int(float(base["running"])))
        self.assertIn("q_w", raw)
        self.assertIn("angleX", raw)
        self.assertIn("mX", raw)
        self.assertIn("t_mono_s", raw)
        self.assertIn("ctl_hex", raw)
        self.assertEqual(len(pipeline.snapshot()["last_raw"]), len(raw))
        self.assertNotIn("label", frame)
        self.assertNotIn("metrics", frame)
        self.assertNotIn("warmup", frame)

    def test_missing_quaternion_is_rejected_but_frame_still_counts_valid(self):
        base = first_valid_row(SAMPLE_100)
        row = dict(base)
        for key in ("q_w", "q_x", "q_y", "q_z"):
            row[key] = ""
        pipeline = MotionPipeline(PipelineConfig(rate_hz=100))
        frame = pipeline.observe_row(duplicate_row(row, 100.0, 1000))
        self.assertIsNotNone(frame)
        self.assertFalse(frame["q_ok"])
        self.assertEqual(pipeline.quality["quat_rejected"], 1)
        self.assertEqual(pipeline.quality["valid_frames"], 1)

    def test_non_valid_ctl_does_not_enter_trajectory(self):
        base = first_valid_row(SAMPLE_100)
        row = dict(base)
        row["ctl_hex"] = "NON_0X11"
        pipeline = MotionPipeline(PipelineConfig(rate_hz=100))
        self.assertIsNone(pipeline.observe_row(row))
        self.assertEqual(pipeline.quality["invalid_frames"], 1)
        self.assertEqual(pipeline.quality["valid_frames"], 0)


if __name__ == "__main__":
    unittest.main()
