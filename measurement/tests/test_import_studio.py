"""Flexible CSV import checks for external RPM logger formats."""

from __future__ import annotations

import csv
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from trajviz.normalize import normalize_row  # noqa: E402
from trajviz.reports import analyze_session  # noqa: E402
from trajviz.studio import build_range_metrics, load_series, load_theory_series  # noqa: E402


class FlexibleImportTest(unittest.TestCase):
    def make_csv(self, folder: Path) -> Path:
        path = folder / "imu_data.csv"
        header = [
            "packet_index", "host_utc", "sensor_ms", "sensor_elapsed_s",
            "decode_status", "AX_m_s2", "AY_m_s2", "AZ_m_s2",
            "aX_m_s2", "aY_m_s2", "aZ_m_s2",
            "GX_raw", "GY_raw", "GZ_raw",
            "quat_w_raw", "quat_x_raw", "quat_y_raw", "quat_z_raw",
        ]
        with path.open("w", encoding="utf-8", newline="") as handle:
            writer = csv.writer(handle)
            writer.writerow(header)
            for index in range(5):
                writer.writerow([
                    index + 1, f"2026-01-01T00:00:0{index}+00:00",
                    index * 1000, index,
                    "ok", -9.80665, 0, 0,
                    0, 0, 0, 0, 0, 0,
                    32768, 0, 0, 0,
                ])
        return path

    def test_external_columns_are_mapped(self) -> None:
        row = {
            "sensor_elapsed_s": "12.5",
            "decode_status": "ok",
            "AX_m_s2": "-9.8",
            "AY_m_s2": "0.2",
            "AZ_m_s2": "0.1",
            "GX_raw": "2",
            "quat_w_raw": "32768",
            "quat_x_raw": "0",
            "quat_y_raw": "0",
            "quat_z_raw": "0",
        }
        normalized = normalize_row(row)
        self.assertAlmostEqual(normalized["t_mono_s"], 12.5)
        self.assertEqual(normalized["ctl_hex"], "0x0fff")
        self.assertAlmostEqual(normalized["AX"], -9.8)
        self.assertAlmostEqual(normalized["gX"], 2 * 0.06103515625)
        self.assertAlmostEqual(normalized["q_w"], 1.0)

    def test_imported_external_csv_analyses_and_loads(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = self.make_csv(Path(temporary))
            entry = {"id": "imports/example/imu_data.csv", "label": "imports/example", "rate_hz": 1.0}
            result = analyze_session(path, entry, segment_s=30)
            self.assertEqual(result["valid_frames"], 5)
            self.assertEqual(result["invalid_frames"], 0)
            run = result["rows"][0]
            self.assertAlmostEqual(run["residual_g_norm"], 9.80665, places=4)
            self.assertEqual(run["duration_s"], 4.0)
            series = load_series(
                path,
                session_id=entry["id"],
                label=entry["label"],
                rate_hz=1.0,
                start_s=0,
                end_s=4,
                cumulative_origin="range",
            )
            self.assertAlmostEqual(series["summary"]["taSMG_range_mps2"], 9.80665, places=4)
            self.assertGreater(len(series["times"]), 0)
            metrics = build_range_metrics(series, lever_arm=0.10)
            self.assertAlmostEqual(metrics["range"]["residual_g_norm"], 9.80665, places=4)
            self.assertEqual(metrics["range"]["samples"], 5)
            self.assertEqual(metrics["window"]["samples"], 5)
            self.assertEqual(metrics["window"]["centrifugal_p95_mps2"], 0.0)
            self.assertAlmostEqual(metrics["taSMG_range_g"], 1.0, places=4)

    def test_theory_series_matches_model_units(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "theory.csv"
            with path.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.writer(handle)
                writer.writerow(["host_elapsed_ns", "ideal_x_model", "ideal_y_model", "ideal_z_model"])
                for index in range(4):
                    writer.writerow([index * 1_000_000_000, 0.0, 0.0, 1.0])
            theory = load_theory_series(path, start_s=0, end_s=3, cumulative_origin="range")
            self.assertEqual(theory["samples"], 4)
            self.assertAlmostEqual(theory["summary"]["taSMG_theory_g"], 1.0, places=6)
            self.assertEqual(theory["times"][0], 0.0)
            self.assertGreater(theory["times"][-1], 0.0)


if __name__ == "__main__":
    unittest.main()
