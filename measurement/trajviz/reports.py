"""Offline RPM analysis for the multi-run / multi-segment evaluation report.

The same :class:`trajviz.rpm.RpmEngine` used by the live and replay streams is
run over whole CSV files and fixed time segments.  Report rows therefore share
the streaming calculator's residual-gravity, coverage, gyroscope and regime
semantics.
"""

from __future__ import annotations

import csv
import math
from pathlib import Path
from typing import Any, Iterator, Optional

from .pipeline import normalize_quaternion, rotate_by_quaternion, to_float
from .protocol import VALID_CTL
from .normalize import normalize_row
from .rpm import RPM_WINDOW_S, RpmEngine


def _vector3(row: dict[str, Any], keys: tuple[str, str, str]) -> Optional[list[float]]:
    values: list[float] = []
    for key in keys:
        value = to_float(row.get(key), default=None)
        if value is None:
            return None
        values.append(value)
    return values


def _rate_actual(samples: int, duration_s: float) -> float:
    if samples > 1 and duration_s > 0:
        return round((samples - 1) / duration_s, 3)
    return 0.0


def _row(
    session_id: str,
    source_label: str,
    scope: str,
    segment_index: Optional[int],
    engine: RpmEngine,
    rate_expected_hz: float,
    session_t0: float,
) -> dict[str, Any]:
    metrics = engine.session_metrics()
    duration = float(metrics.get("duration_s", 0.0))
    start = (engine.first_t - session_t0) if engine.first_t is not None else 0.0
    end = (engine.last_t - session_t0) if engine.last_t is not None else 0.0
    return {
        "row_id": f"{session_id}|run" if scope == "run" else f"{session_id}|segment|{segment_index}",
        "session_id": session_id,
        "session_label": source_label,
        "scope": scope,
        "segment_index": segment_index,
        "mode": "rpm",
        "start_s": round(max(0.0, start), 3),
        "end_s": round(max(0.0, end), 3),
        "duration_s": round(duration, 3),
        "rate_expected_hz": round(rate_expected_hz, 3),
        "rate_actual_hz": _rate_actual(int(metrics.get("samples", 0)), duration),
        "samples": int(metrics.get("samples", 0)),
        "abs_A_mean": metrics.get("abs_A_mean", 0.0),
        "residual_g_norm": metrics.get("residual_g_norm", 0.0),
        "residual_g_ratio": metrics.get("residual_g_ratio", 0.0),
        "coverage_pct": metrics.get("coverage_pct", 0.0),
        "gyro_mean_dps": metrics.get("gyro_mean_dps", 0.0),
        "gyro_rms_dps": metrics.get("gyro_rms_dps", 0.0),
        "gyro_p95_dps": metrics.get("gyro_p95_dps", 0.0),
        "gyro_max_dps": metrics.get("gyro_max_dps", 0.0),
        "regime": metrics.get("regime", "idle"),
    }


def analyze_session(
    path: Path,
    entry: dict[str, Any],
    segment_s: float = 30.0,
    window_s: float = RPM_WINDOW_S,
) -> dict[str, Any]:
    """Analyze one CSV session into a whole-run row plus fixed time segments."""
    session_id = entry.get("id") or path.parent.name
    label = entry.get("label") or session_id
    rate_expected = float(entry.get("rate_hz") or 100.0)
    segment_s = max(1.0, float(segment_s))

    whole = RpmEngine(window_s)
    current_segment: Optional[RpmEngine] = None
    current_index: Optional[int] = None
    rows: list[dict[str, Any]] = []
    valid_frames = 0
    invalid_frames = 0
    first_valid_t: Optional[float] = None
    session_t0: Optional[float] = None

    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            if not row.get("t_mono_s") or not row.get("ctl_hex") or not row.get("AX"):
                row = normalize_row(row)
            ctl = (row.get("ctl_hex") or "").strip().lower()
            if ctl != VALID_CTL:
                invalid_frames += 1
                continue
            t_abs = to_float(row.get("t_mono_s"), default=None)
            if t_abs is None:
                continue
            if first_valid_t is None:
                first_valid_t = t_abs
                session_t0 = t_abs
            valid_frames += 1
            t_rel = t_abs - first_valid_t
            segment_index = int(math.floor(max(0.0, t_rel) / segment_s))
            if current_index != segment_index:
                if current_segment is not None and current_index is not None:
                    rows.append(
                        _row(
                            session_id,
                            label,
                            "segment",
                            current_index,
                            current_segment,
                            rate_expected,
                            session_t0,
                        )
                    )
                current_segment = RpmEngine(window_s)
                current_index = segment_index

            a_body = _vector3(row, ("AX", "AY", "AZ"))
            gyro = _vector3(row, ("gX", "gY", "gZ"))
            gyro_norm = math.sqrt(sum(v * v for v in gyro)) if gyro is not None else None
            q_raw = _vector3(row, ("q_w", "q_x", "q_y", "q_z"))
            gyro_world: Optional[list[float]] = None
            if q_raw is not None and gyro is not None:
                q, _ = normalize_quaternion(q_raw)
                if q is not None:
                    gyro_world = rotate_by_quaternion(q, gyro)

            whole.add_sample(t_abs, a_body, gyro_norm, gyro_world)
            if current_segment is not None:
                current_segment.add_sample(t_abs, a_body, gyro_norm, gyro_world)

    if current_segment is not None and current_index is not None:
        rows.append(
            _row(session_id, label, "segment", current_index, current_segment, rate_expected, session_t0 or 0.0)
        )

    run_rows = []
    if valid_frames > 0:
        run_rows.append(_row(session_id, label, "run", None, whole, rate_expected, session_t0 or 0.0))
    returns = {
        "session_id": session_id,
        "session_label": label,
        "rows": run_rows + rows,
        "valid_frames": valid_frames,
        "invalid_frames": invalid_frames,
        "segment_s": segment_s,
    }
    return returns


def analyze_sessions(
    entries: list[dict[str, Any]],
    segment_s: float = 30.0,
    window_s: float = RPM_WINDOW_S,
) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    errors: list[dict[str, str]] = []
    for entry in entries:
        path = Path(entry.get("path", ""))
        try:
            result = analyze_session(path, entry, segment_s=segment_s, window_s=window_s)
        except Exception as exc:  # keep the report usable if one CSV is broken
            errors.append({"session_id": str(entry.get("id", "")), "error": str(exc)})
            continue
        rows.extend(result["rows"])
    return {"rows": rows, "errors": errors, "segment_s": segment_s}
