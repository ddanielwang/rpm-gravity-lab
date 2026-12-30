"""Publication figure and report generation for RPM measurement sessions.

The interactive browser keeps the live pipeline intentionally small.  This
module performs the heavier offline analysis for arbitrary time ranges and
render publication figures (PNG/SVG/PDF) plus a self-contained report package.
Matplotlib is imported lazily so BLE/replay still work without it.
"""

from __future__ import annotations

import base64
import csv
import io
import json
import math
import os
from pathlib import Path
import tempfile
import threading
import time
import zipfile
from collections import OrderedDict
from typing import Any, Optional

from .normalize import normalize_row
from .pipeline import normalize_quaternion, rotate_by_quaternion, to_float
from .protocol import VALID_CTL
from .rpm import RPM_WINDOW_S, RpmEngine

G = 9.80665
DEFAULT_RADIUS_M = 0.10

# Matplotlib must never attempt to use a GUI or a read-only home cache.
def _mpl_dir() -> str:
    candidates = [
        Path(__file__).resolve().parent.parent / ".runtime" / "matplotlib",
        Path(tempfile.gettempdir()) / "rpm-gravity-matplotlib",
    ]
    for candidate in candidates:
        try:
            candidate.mkdir(parents=True, exist_ok=True)
            probe = candidate / ".write-test"
            probe.write_text("ok", encoding="ascii")
            probe.unlink(missing_ok=True)
            return str(candidate.resolve())
        except OSError:
            continue
    return tempfile.gettempdir()


os.environ.setdefault("MPLCONFIGDIR", _mpl_dir())

_cache_lock = threading.Lock()
_series_cache: "OrderedDict[tuple[Any, ...], dict[str, Any]]" = OrderedDict()
_CACHE_MAX = 4


def _finite(value: Any) -> Optional[float]:
    number = to_float(value, default=None)
    if number is None or not math.isfinite(number):
        return None
    return float(number)


def _norm3(values: list[float]) -> float:
    return math.sqrt(values[0] * values[0] + values[1] * values[1] + values[2] * values[2])


def load_series(
    path: Path,
    *,
    session_id: str = "",
    label: str = "",
    rate_hz: float = 100.0,
    start_s: Optional[float] = None,
    end_s: Optional[float] = None,
    cumulative_origin: str = "range",
    progress: Optional[Any] = None,
) -> dict[str, Any]:
    """Analyse one CSV over a range and return decimated plot arrays + metrics.

    ``start_s``/``end_s`` are relative to the first valid frame.  ``range``
    cumulative restarts at the selected start; ``session`` cumulative includes
    all earlier samples while still plotting only the selected window.
    """
    path = Path(path)
    key = (str(path), path.stat().st_mtime_ns, path.stat().st_size, start_s, end_s, cumulative_origin)
    with _cache_lock:
        cached = _series_cache.get(key)
        if cached is not None:
            _series_cache.move_to_end(key)
            return cached

    if cumulative_origin not in ("range", "session"):
        cumulative_origin = "range"
    if progress:
        progress("loading")
    start = max(0.0, float(start_s or 0.0))
    requested_end = None if end_s is None else max(start, float(end_s))
    plot_dt = max(0.1, ((requested_end - start) if requested_end and requested_end > start else 60.0) / 5000.0)
    gvt_dt = max(0.02, ((requested_end - start) if requested_end and requested_end > start else 60.0) / 20000.0)

    rows = 0
    valid = 0
    t0: Optional[float] = None
    last_t: Optional[float] = None
    end_used = requested_end

    # Cumulative (sample mean, matching the measurement RPM engine).
    cum_sum = [0.0, 0.0, 0.0]
    cum_count = 0
    # Plot bin accumulators.
    bin_sum = [0.0, 0.0, 0.0]
    bin_gyro = [0.0, 0.0, 0.0]
    bin_count = 0
    gvt_sum = [0.0, 0.0, 0.0]
    gvt_count = 0
    next_plot = start
    next_gvt = start

    times: list[float] = []
    smg: list[float] = []
    ax: list[float] = []
    ay: list[float] = []
    az: list[float] = []
    gx: list[float] = []
    gy: list[float] = []
    gz: list[float] = []
    dirs: list[list[float]] = []
    valid_in_range = 0

    engine = RpmEngine(RPM_WINDOW_S)

    def emit_plot(t_rel: float) -> None:
        nonlocal bin_count, bin_sum, bin_gyro, gvt_count, gvt_sum
        if cum_count:
            c = [v / cum_count for v in cum_sum]
            times.append(max(0.0, t_rel - start))
            smg.append(_norm3(c))
            if bin_count:
                ax.append(bin_sum[0] / bin_count)
                ay.append(bin_sum[1] / bin_count)
                az.append(bin_sum[2] / bin_count)
                gx.append(bin_gyro[0] / bin_count)
                gy.append(bin_gyro[1] / bin_count)
                gz.append(bin_gyro[2] / bin_count)
            else:
                ax.append(float("nan")); ay.append(float("nan")); az.append(float("nan"))
                gx.append(float("nan")); gy.append(float("nan")); gz.append(float("nan"))
        bin_sum = [0.0, 0.0, 0.0]
        bin_gyro = [0.0, 0.0, 0.0]
        bin_count = 0

    def emit_gvt(t_rel: float) -> None:
        nonlocal gvt_count, gvt_sum
        if gvt_count:
            magnitude = _norm3(gvt_sum)
            if magnitude > 1e-9:
                dirs.append([gvt_sum[0] / magnitude, gvt_sum[1] / magnitude, gvt_sum[2] / magnitude])
        gvt_sum = [0.0, 0.0, 0.0]
        gvt_count = 0

    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            rows += 1
            if not row.get("t_mono_s") or not row.get("ctl_hex") or not row.get("AX"):
                row = normalize_row(row)
            ctl = (row.get("ctl_hex") or "").strip().lower()
            t_abs = _finite(row.get("t_mono_s"))
            if t_abs is None:
                continue
            if t0 is None:
                t0 = t_abs
            t_rel = t_abs - t0
            if last_t is not None and t_rel < last_t - 0.5:
                continue
            last_t = t_rel
            if ctl == VALID_CTL:
                valid += 1
            else:
                continue
            if t_rel < start - 1e-9:
                # Session-origin cumulative needs the earlier samples; range
                # cumulative intentionally ignores them.
                if cumulative_origin == "session":
                    a = [_finite(row.get("AX")), _finite(row.get("AY")), _finite(row.get("AZ"))]
                    if all(v is not None for v in a):
                        cum_sum[0] += a[0]; cum_sum[1] += a[1]; cum_sum[2] += a[2]
                        cum_count += 1
                continue
            if requested_end is not None and t_rel > requested_end + 1e-9:
                end_used = requested_end
                break
            a = [_finite(row.get("AX")), _finite(row.get("AY")), _finite(row.get("AZ"))]
            gyro = [_finite(row.get("gX")), _finite(row.get("gY")), _finite(row.get("gZ"))]
            if any(v is None for v in a):
                continue
            if any(v is None for v in gyro):
                gyro = [0.0, 0.0, 0.0]
            q_raw = [_finite(row.get("q_w")), _finite(row.get("q_x")), _finite(row.get("q_y")), _finite(row.get("q_z"))]
            gyro_world = None
            if all(v is not None for v in q_raw):
                q, _ = normalize_quaternion(q_raw)
                if q is not None:
                    gyro_world = rotate_by_quaternion(q, gyro)
            valid_in_range += 1
            engine.add_sample(t_rel, a, _norm3(gyro), gyro_world)
            cum_sum[0] += a[0]; cum_sum[1] += a[1]; cum_sum[2] += a[2]
            cum_count += 1
            bin_sum[0] += a[0]; bin_sum[1] += a[1]; bin_sum[2] += a[2]
            bin_gyro[0] += gyro[0]; bin_gyro[1] += gyro[1]; bin_gyro[2] += gyro[2]
            bin_count += 1
            gvt_sum[0] += a[0]; gvt_sum[1] += a[1]; gvt_sum[2] += a[2]
            gvt_count += 1
            if t_rel >= next_plot - 1e-9:
                emit_plot(t_rel)
                while next_plot <= t_rel + 1e-9:
                    next_plot += plot_dt
            if t_rel >= next_gvt - 1e-9:
                emit_gvt(t_rel)
                while next_gvt <= t_rel + 1e-9:
                    next_gvt += gvt_dt
        # End-of-file flush.
        if cum_count:
            emit_plot(last_t if last_t is not None else start)
            emit_gvt(last_t if last_t is not None else start)
    if progress:
        progress("computing")
    if t0 is None or last_t is None:
        raise ValueError("CSV contains no valid RPM frames")
    if end_used is None:
        end_used = last_t
    snapshot = engine.snapshot(include_heatmap=False)
    metrics = snapshot["session"]
    result = {
        "session_id": session_id,
        "session_label": label,
        "start_s": round(start, 3),
        "end_s": round(float(end_used), 3),
        "duration_s": round(max(0.0, float(end_used) - start), 3),
        "samples": valid_in_range,
        "rows": rows,
        "valid_frames": valid,
        "rate_hz": round(float(rate_hz), 3),
        "cumulative_origin": cumulative_origin,
        "times": times,
        "smg": smg,
        "ax": ax, "ay": ay, "az": az,
        "gx": gx, "gy": gy, "gz": gz,
        "dirs": dirs,
        "summary": {
            "taSMG_range_g": metrics.get("residual_g_norm", 0.0) / G,
            "taSMG_range_mps2": metrics.get("residual_g_norm", 0.0),
            "taSMG_cumulative_g": (smg[-1] / G) if smg else 0.0,
            "taSMG_cumulative_mps2": smg[-1] if smg else 0.0,
            "coverage_pct": metrics.get("coverage_pct", 0.0),
            "gyro_p95_dps": metrics.get("gyro_p95_dps", 0.0),
            "gyro_mean_dps": metrics.get("gyro_mean_dps", 0.0),
            "abs_A_mean": metrics.get("abs_A_mean", 0.0),
            "regime": metrics.get("regime", "idle"),
            "duration_s": metrics.get("duration_s", 0.0),
        },
        "engine": {
            "session": metrics,
            "window": snapshot["window"],
            "instant": snapshot["instant"],
            "window_s_target": snapshot["window_s_target"],
        },
    }
    with _cache_lock:
        _series_cache[key] = result
        while len(_series_cache) > _CACHE_MAX:
            _series_cache.popitem(last=False)
    return result





def build_range_metrics(data: dict[str, Any], lever_arm: Any = 0.10) -> dict[str, Any]:
    """Return engine metrics for the selected range and the final 10 s window.

    The RpmEngine is the same calculator used by live/replay and the figures.
    The selected range is the engine's "session"; the window is the last
    ``RPM_WINDOW_S`` seconds ending at the selected end.  Centrifugal values
    use the same a_c = omega^2 r convention with the selected lever arm.
    """
    try:
        radius = float(lever_arm)
    except (TypeError, ValueError):
        radius = 0.10
    if not math.isfinite(radius):
        radius = 0.10
    radius = max(0.0, min(10.0, radius))
    engine = data.get("engine") or {}
    range_metrics = dict(engine.get("session") or {})
    window = dict(engine.get("window") or {})
    instant = dict(engine.get("instant") or {})

    def centrifugal(p95_dps: Any) -> float:
        value = _to_float(p95_dps, 0.0) or 0.0
        return round(((value * math.pi / 180.0) ** 2) * radius, 5)

    range_metrics["centrifugal_p95_mps2"] = centrifugal(range_metrics.get("gyro_p95_dps"))
    window["centrifugal_p95_mps2"] = centrifugal(window.get("gyro_p95_dps"))
    instantaneous_gyro = instant.get("abs_gyro")
    instant["a_c_current_mps2"] = (
        round(((float(instantaneous_gyro) * math.pi / 180.0) ** 2) * radius, 5)
        if instantaneous_gyro is not None
        else None
    )
    summary = data.get("summary") or {}
    duration = _to_float(data.get("duration_s"), 0.0) or 0.0
    samples = int(data.get("samples") or 0)
    return {
        "session_id": data.get("session_id"),
        "session_label": data.get("session_label"),
        "start_s": data.get("start_s"),
        "end_s": data.get("end_s"),
        "duration_s": duration,
        "cumulative_origin": data.get("cumulative_origin"),
        "lever_arm_m": round(radius, 6),
        "samples": samples,
        "rows": data.get("rows"),
        "valid_frames": data.get("valid_frames"),
        "rate_hz": data.get("rate_hz"),
        "rate_actual_hz": round((samples - 1) / duration, 3) if samples > 1 and duration > 0 else 0.0,
        "window_s_target": engine.get("window_s_target", RPM_WINDOW_S),
        "taSMG_range_mps2": summary.get("taSMG_range_mps2"),
        "taSMG_range_g": summary.get("taSMG_range_g"),
        "taSMG_cumulative_mps2": summary.get("taSMG_cumulative_mps2"),
        "taSMG_cumulative_g": summary.get("taSMG_cumulative_g"),
        "range": range_metrics,
        "window": window,
        "instant": instant,
    }


def load_theory_series(
    path: Path,
    *,
    start_s: Optional[float] = None,
    end_s: Optional[float] = None,
    cumulative_origin: str = "range",
) -> dict[str, Any]:
    """Load an ideal/theory CSV and return a cumulative taSMG curve in g.

    Supports the companion ``ideal.csv`` format (host_elapsed_ns plus
    ideal_x_model/ideal_y_model/ideal_z_model unit vectors) as well as generic
    t + AX/AY/AZ specific-force columns.  The curve is a sample mean; no
    measurement hardware assumptions are introduced.
    """
    path = Path(path)
    start = max(0.0, float(start_s or 0.0))
    requested_end = None if end_s is None else max(start, float(end_s))
    plot_dt = max(0.1, ((requested_end - start) if requested_end and requested_end > start else 60.0) / 5000.0)
    t0: Optional[float] = None
    last_t: Optional[float] = None
    cum = [0.0, 0.0, 0.0]
    count = 0
    times: list[float] = []
    smg: list[float] = []
    next_plot = start
    total_rows = 0
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        fields = reader.fieldnames or []
        time_key = next((key for key in ("t_mono_s", "time_s", "t_s", "sensor_elapsed_s") if key in fields), None)
        if "host_elapsed_ns" in fields:
            time_key = "host_elapsed_ns"
        vector_keys: Optional[tuple[str, str, str]] = None
        scale = 1.0
        if all(key in fields for key in ("ideal_x_model", "ideal_y_model", "ideal_z_model")):
            vector_keys = ("ideal_x_model", "ideal_y_model", "ideal_z_model")
            scale = 1.0
        elif all(key in fields for key in ("AX", "AY", "AZ")):
            vector_keys = ("AX", "AY", "AZ")
            scale = 1.0 / G
        elif all(key in fields for key in ("AX_m_s2", "AY_m_s2", "AZ_m_s2")):
            vector_keys = ("AX_m_s2", "AY_m_s2", "AZ_m_s2")
            scale = 1.0 / G
        elif all(key in fields for key in ("ax", "ay", "az")):
            vector_keys = ("ax", "ay", "az")
            scale = 1.0 / G
        if time_key is None or vector_keys is None:
            raise ValueError("theory CSV needs a time column and ideal/AX/AY/AZ vector columns")
        for row in reader:
            total_rows += 1
            t_raw = _finite(row.get(time_key))
            if t_raw is None:
                continue
            t_value = t_raw / 1e9 if time_key == "host_elapsed_ns" else t_raw
            if t0 is None:
                t0 = t_value
            t_rel = t_value - t0
            if last_t is not None and t_rel < last_t - 0.5:
                continue
            last_t = t_rel
            values = [_finite(row.get(key)) for key in vector_keys]
            if any(value is None for value in values):
                continue
            vector = [value * scale for value in values]
            if t_rel < start - 1e-9:
                if cumulative_origin == "session":
                    cum[0] += vector[0]; cum[1] += vector[1]; cum[2] += vector[2]
                    count += 1
                continue
            if requested_end is not None and t_rel > requested_end + 1e-9:
                break
            cum[0] += vector[0]; cum[1] += vector[1]; cum[2] += vector[2]
            count += 1
            if t_rel >= next_plot - 1e-9:
                magnitude = _norm3([cum[0] / count, cum[1] / count, cum[2] / count]) if count else 0.0
                times.append(max(0.0, t_rel - start))
                smg.append(magnitude)
                while next_plot <= t_rel + 1e-9:
                    next_plot += plot_dt
    if t0 is None:
        raise ValueError("theory CSV contains no valid rows")
    if count:
        magnitude = _norm3([cum[0] / count, cum[1] / count, cum[2] / count])
        times.append(max(0.0, (last_t or start) - start))
        smg.append(magnitude)
    end_used = requested_end if requested_end is not None else (last_t or start)
    return {
        "times": times,
        "smg": smg,
        "start_s": start,
        "end_s": float(end_used),
        "rows": total_rows,
        "samples": count,
        "summary": {
            "taSMG_theory_g": (smg[-1] if smg else 0.0),
        },
    }

# ---------------------------------------------------------------------------
# Figure rendering
# ---------------------------------------------------------------------------
def _mpl():
    os.environ.setdefault("MPLCONFIGDIR", _mpl_dir())
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    return plt


APPLE = {
    "text": "#1d1d1f",
    "muted": "#6e6e73",
    "grid": "#d2d2d7",
    "blue": "#0071e3",
    "orange": "#ff9500",
    "green": "#34c759",
    "red": "#ff3b30",
    "purple": "#af52de",
    "cyan": "#5ac8fa",
    "surface": "#ffffff",
}


def _style(plt, grid: bool = True) -> None:
    plt.rcParams.update({
        "figure.facecolor": APPLE["surface"],
        "axes.facecolor": APPLE["surface"],
        "axes.edgecolor": APPLE["grid"],
        "axes.labelcolor": APPLE["text"],
        "axes.titlecolor": APPLE["text"],
        "xtick.color": APPLE["muted"],
        "ytick.color": APPLE["muted"],
        "text.color": APPLE["text"],
        "font.family": "DejaVu Sans",
        "font.size": 9.5,
        "axes.titlesize": 12,
        "axes.labelsize": 10,
        "legend.fontsize": 8.5,
        "legend.frameon": False,
        "axes.grid": grid,
        "grid.color": APPLE["grid"],
        "grid.alpha": 0.55,
        "grid.linewidth": 0.55,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "savefig.facecolor": APPLE["surface"],
        "savefig.edgecolor": APPLE["surface"],
        "pdf.fonttype": 42,
        "ps.fonttype": 42,
    })


def _fmt(value: str) -> str:
    return value.lower() if value.lower() in ("png", "svg", "pdf") else "png"


def _to_float(value: Any, default: Optional[float] = None) -> Optional[float]:
    try:
        if value is None or value == "":
            return default
        number = float(value)
        return number if math.isfinite(number) else default
    except (TypeError, ValueError):
        return default


def _apply_ylim(ax, low: Any, high: Any) -> None:
    lo = _to_float(low)
    hi = _to_float(high)
    if lo is not None and hi is not None and hi > lo:
        ax.set_ylim(lo, hi)
    elif lo is not None:
        ax.set_ylim(bottom=lo)
    elif hi is not None:
        ax.set_ylim(top=hi)


def _save(fig, fmt: str, dpi: int, transparent: bool = False) -> bytes:
    buf = io.BytesIO()
    fig.savefig(
        buf,
        format=_fmt(fmt),
        dpi=int(dpi),
        bbox_inches="tight",
        pad_inches=0.08,
        transparent=transparent,
        facecolor="none" if transparent else APPLE["surface"],
        edgecolor="none" if transparent else APPLE["surface"],
    )
    data = buf.getvalue()
    buf.close()
    return data


def render_figure(data: dict[str, Any], spec: dict[str, Any]) -> tuple[bytes, str]:
    plt = _mpl()
    _style(plt, bool(spec.get("grid", True)))
    kind = spec.get("type", "taSMG")
    fmt = _fmt(spec.get("format", "png"))
    dpi = max(72, min(1200, int(_to_float(spec.get("dpi"), 300) or 300)))
    width = max(3.0, min(20.0, _to_float(spec.get("width"), 7.2) or 7.2))
    height = max(2.0, min(20.0, _to_float(spec.get("height"), 4.0) or 4.0))
    title = str(spec.get("title") or "").strip()
    t = data["times"]
    show_legend = bool(spec.get("legend", True))
    transparent = spec.get("background", "white") == "transparent"

    def style_background(fig_obj) -> None:
        if not transparent:
            return
        fig_obj.patch.set_alpha(0)
        for axis in fig_obj.axes:
            axis.patch.set_alpha(0)
            axis.set_facecolor("none")
            if hasattr(axis, "zaxis"):
                for pane in (axis.xaxis.pane, axis.yaxis.pane, axis.zaxis.pane):
                    pane.fill = False
                    pane.set_edgecolor(APPLE["grid"])

    if kind == "taSMG":
        fig, ax = plt.subplots(figsize=(width, height))
        unit = spec.get("unit", "g")
        scale = 1.0 if unit == "m/s2" else 1.0 / G
        show_actual = bool(spec.get("show_actual", True))
        theory = data.get("theory") if spec.get("show_theory") else None
        show_theory = bool(theory)
        if not show_actual and not show_theory:
            raise ValueError("select at least one taSMG curve")
        series = []
        if show_actual:
            series.append((t, [v * scale for v in data["smg"]], "Measured", APPLE["blue"], "-"))
        if show_theory:
            theory_scale = G if unit == "m/s2" else 1.0
            series.append((theory["times"], [v * theory_scale for v in theory["smg"]], "Theory", APPLE["orange"], "--"))
        low = _to_float(spec.get("ymin"))
        high = _to_float(spec.get("ymax"))
        log = bool(spec.get("log", False))
        all_values = [value for _, values, *_ in series for value in values]
        if log:
            floor = _to_float(spec.get("log_floor"), 1e-9) or 1e-9
            all_values = [max(value, floor) for value in all_values]
            ax.set_yscale("log")
            if low is None:
                low = min(all_values) * 0.8 if all_values else floor
                low = max(low, floor)
            if high is None:
                high = max(all_values) * 1.25 if all_values else floor * 10
            _apply_ylim(ax, low, high)
        else:
            _apply_ylim(ax, low, high)
        for x, values, label, color, linestyle in series:
            ax.plot(x, values, color=color, linewidth=1.0, linestyle=linestyle, label=label)
        ax.set_xlabel("Time in selected range (s)")
        ax.set_ylabel(f"taSMG ({'g' if unit == 'g' else 'm/s²'})")
        all_x = [x for x, *_ in series for x in x]
        if all_x:
            ax.set_xlim(min(all_x), max(all_x) if max(all_x) > min(all_x) else min(all_x) + 1.0)
        ax.set_title(title or "Cumulative taSMG")
        if show_legend and len(series) > 1:
            ax.legend(loc="upper right")
        ax.margins(x=0)
        style_background(fig)
        fig.tight_layout()
        body = _save(fig, fmt, dpi, transparent)
        plt.close(fig)
        return body, fmt

    if kind == "axes":
        fig, (ax_a, ax_g) = plt.subplots(
            2, 1, figsize=(width, height), sharex=True,
            gridspec_kw={"height_ratios": [1.15, 1.0], "hspace": 0.55},
        )
        accel_unit = spec.get("accel_unit", "m/s2")
        a_scale = 1.0 if accel_unit == "m/s2" else 1.0 / G
        ax_a.plot(t, [v * a_scale for v in data["ax"]], color=APPLE["red"], linewidth=1.0, label="AX")
        ax_a.plot(t, [v * a_scale for v in data["ay"]], color=APPLE["green"], linewidth=1.0, label="AY")
        ax_a.plot(t, [v * a_scale for v in data["az"]], color=APPLE["blue"], linewidth=1.0, label="AZ")
        _apply_ylim(ax_a, spec.get("accel_ymin"), spec.get("accel_ymax"))
        ax_a.set_ylabel(f"Acceleration ({'g' if accel_unit == 'g' else 'm/s²'})")
        ax_a.set_title(title or "Three-axis acceleration and angular rate", pad=28)
        if show_legend:
            ax_a.legend(loc="lower right", bbox_to_anchor=(1.0, 1.0), ncol=3, borderaxespad=0.0)
        ax_g.plot(t, data["gx"], color=APPLE["orange"], linewidth=1.0, label="gX")
        ax_g.plot(t, data["gy"], color=APPLE["purple"], linewidth=1.0, label="gY")
        ax_g.plot(t, data["gz"], color=APPLE["cyan"], linewidth=1.0, label="gZ")
        _apply_ylim(ax_g, spec.get("gyro_ymin"), spec.get("gyro_ymax"))
        ax_g.set_ylabel("Angular rate (°/s)")
        ax_g.set_xlabel("Time in selected range (s)")
        if show_legend:
            ax_g.legend(loc="lower right", bbox_to_anchor=(1.0, 1.0), ncol=3, borderaxespad=0.0)
        if t:
            ax_a.set_xlim(min(t), max(t) if max(t) > min(t) else min(t) + 1.0)
        ax_g.margins(x=0)
        style_background(fig)
        fig.tight_layout(rect=(0.0, 0.0, 1.0, 0.95))
        body = _save(fig, fmt, dpi, transparent)
        plt.close(fig)
        return body, fmt

    if kind == "gvt":
        fig = plt.figure(figsize=(min(width, height), min(width, height)))
        ax = fig.add_subplot(111, projection="3d")
        ax.computed_zorder = False
        ax.set_facecolor(APPLE["surface"])
        import numpy as np

        sphere_fill = str(spec.get("sphere_fill") or "white").lower()
        show_surface = sphere_fill != "transparent"
        reference_grid = spec.get("reference_grid", True)
        if isinstance(reference_grid, str):
            reference_grid = reference_grid.strip().lower() not in ("0", "false", "off", "hide", "hidden")
        show_reference_grid = bool(reference_grid)

        # Preflight-style reference sphere: opaque white surface with the same
        # sparse 5-latitude / 12-meridian grey grid used by the interactive view.
        if show_surface:
            u = np.linspace(0.0, 2.0 * math.pi, 97)
            v = np.linspace(-math.pi / 2.0, math.pi / 2.0, 49)
            sx = np.outer(np.cos(u), np.cos(v))
            sy = np.outer(np.sin(u), np.cos(v))
            sz = np.outer(np.ones_like(u), np.sin(v))
            ax.plot_surface(
                sx, sy, sz,
                color="#ffffff",
                linewidth=0,
                antialiased=True,
                shade=False,
                rcount=49,
                ccount=73,
                zorder=0,
            )
        elev = _to_float(spec.get("elev"), 22.0) or 22.0
        azim = _to_float(spec.get("azim"), 62.0) or 62.0
        er = math.radians(elev)
        ar = math.radians(azim)
        camera = np.array([
            math.cos(er) * math.cos(ar),
            math.cos(er) * math.sin(ar),
            math.sin(er),
        ])
        if show_reference_grid:
            for lat in (-60.0, -30.0, 0.0, 30.0, 60.0):
                theta = math.radians(90.0 - lat)
                phis = np.linspace(-math.pi, math.pi, 97)
                radius = 1.004
                xs = radius * math.sin(theta) * np.cos(phis)
                ys = radius * math.sin(theta) * np.sin(phis)
                zs = radius * math.cos(theta) * np.ones_like(phis)
                front = np.column_stack((xs, ys, zs)) @ camera > 0
                visible = front if show_surface else np.ones_like(front, dtype=bool)
                ax.plot(
                    np.where(visible, xs, np.nan),
                    np.where(visible, ys, np.nan),
                    np.where(visible, zs, np.nan),
                    color="#8e8e93", linewidth=0.45, alpha=0.36, zorder=2,
                )
            for m in range(12):
                phi = (m / 12.0) * 2.0 * math.pi - math.pi
                thetas = np.linspace(-math.pi / 2.0, math.pi / 2.0, 65)
                radius = 1.004
                xs = radius * np.cos(thetas) * math.cos(phi)
                ys = radius * np.cos(thetas) * math.sin(phi)
                zs = radius * np.sin(thetas)
                front = np.column_stack((xs, ys, zs)) @ camera > 0
                visible = front if show_surface else np.ones_like(front, dtype=bool)
                ax.plot(
                    np.where(visible, xs, np.nan),
                    np.where(visible, ys, np.nan),
                    np.where(visible, zs, np.nan),
                    color="#8e8e93", linewidth=0.45, alpha=0.36, zorder=2,
                )

        dirs = data.get("dirs") or []
        if dirs:
            pts = np.asarray(dirs, dtype=float)
            if len(pts) >= 7:
                padded = np.pad(pts, ((3, 3), (0, 0)), mode="edge")
                kernel = np.ones(7) / 7.0
                smoothed = np.column_stack([
                    np.convolve(padded[:, axis], kernel, mode="valid")
                    for axis in range(3)
                ])
                norms = np.linalg.norm(smoothed, axis=1, keepdims=True)
                smoothed = smoothed / np.where(norms > 1e-9, norms, 1.0)
            else:
                smoothed = pts
            if len(smoothed) > 9000:
                keep = np.linspace(0, len(smoothed) - 1, 9000).astype(int)
                pts_plot = smoothed[keep]
            else:
                pts_plot = smoothed
            path_front = pts_plot @ camera > 0
            path_visible = path_front if show_surface else np.ones_like(path_front, dtype=bool)
            ax.plot(
                np.where(path_visible, pts_plot[:, 0], np.nan),
                np.where(path_visible, pts_plot[:, 1], np.nan),
                np.where(path_visible, pts_plot[:, 2], np.nan),
                color="#ff3b30", linewidth=1.2, alpha=0.95,
                antialiased=True, solid_capstyle="round", solid_joinstyle="round",
                label="GVT", zorder=4,
            )
            if bool(spec.get("show_start", True)):
                ax.scatter(pts[0, 0], pts[0, 1], pts[0, 2], color="#248a3d", s=24, depthshade=False, label="start", zorder=5)
            if bool(spec.get("show_end", True)):
                ax.scatter(pts[-1, 0], pts[-1, 1], pts[-1, 2], color="#ff9500", s=24, depthshade=False, label="end", zorder=5)
            if show_legend and (spec.get("show_start", True) or spec.get("show_end", True)):
                ax.legend(loc="upper right", fontsize=8)

        xmin = _to_float(spec.get("xmin"), -1.05) or -1.05
        xmax = _to_float(spec.get("xmax"), 1.05) or 1.05
        ymin = _to_float(spec.get("ymin"), -1.05) or -1.05
        ymax = _to_float(spec.get("ymax"), 1.05) or 1.05
        zmin = _to_float(spec.get("zmin"), -1.05) or -1.05
        zmax = _to_float(spec.get("zmax"), 1.05) or 1.05
        ax.set_xlim(xmin, xmax)
        ax.set_ylim(ymin, ymax)
        ax.set_zlim(zmin, zmax)
        for axis, lo, hi in ((ax.xaxis, xmin, xmax), (ax.yaxis, ymin, ymax), (ax.zaxis, zmin, zmax)):
            axis.set_ticks(np.linspace(lo, hi, 5))
            axis.set_ticklabels([])
            axis.set_label_position("lower" if axis is ax.zaxis else "default")
        ax.xaxis.set_label_text("X-axis")
        ax.yaxis.set_label_text("Y-axis")
        ax.zaxis.set_label_text("Z-axis")
        ax.zaxis.labelpad = -14
        ax.xaxis.labelpad = -14
        ax.yaxis.labelpad = -14
        for axis, color in ((ax.xaxis, "#e9e9ed"), (ax.yaxis, "#e9e9ed"), (ax.zaxis, "#e9e9ed")):
            axis.pane.set_facecolor(color)
            axis.pane.set_edgecolor("#c7c7cc")
            axis.pane.set_linewidth(0.35)
            axis.pane.set_alpha(0.18)
        ax.set_box_aspect([1.0, 1.0, 1.0])
        ax.view_init(elev=elev, azim=azim)
        ax.set_title(title or "Gravity vector trajectory (body frame)")
        try:
            ax.set_proj_type("ortho")
        except Exception:
            pass
        ax.grid(True, color=APPLE["grid"], alpha=0.18, linewidth=0.30)
        for axis in (ax.xaxis, ax.yaxis, ax.zaxis):
            axis.set_tick_params(
                labelbottom=False,
                labeltop=False,
                labelleft=False,
                labelright=False,
                length=0,
            )
            axis._axinfo["tick"]["inward_factor"] = 0.0
            axis._axinfo["tick"]["outward_factor"] = 0.0
        style_background(fig)
        fig.tight_layout()
        body = _save(fig, fmt, dpi, transparent)
        plt.close(fig)
        return body, fmt

    raise ValueError(f"unknown figure type: {kind}")


def _summary_rows(data: dict[str, Any]) -> list[tuple[str, Any]]:
    s = data["summary"]
    rows = [
        ("session", data.get("session_label") or data.get("session_id")),
        ("start_s", data["start_s"]),
        ("end_s", data["end_s"]),
        ("duration_s", data["duration_s"]),
        ("samples", data["samples"]),
        ("rate_hz", data["rate_hz"]),
        ("cumulative_origin", data["cumulative_origin"]),
        ("taSMG_range_g", s["taSMG_range_g"]),
        ("taSMG_range_mps2", s["taSMG_range_mps2"]),
        ("taSMG_cumulative_g", s["taSMG_cumulative_g"]),
        ("coverage_pct", s["coverage_pct"]),
        ("gyro_p95_dps", s["gyro_p95_dps"]),
        ("gyro_mean_dps", s["gyro_mean_dps"]),
        ("regime", s["regime"]),
    ]
    theory = data.get("theory")
    if theory:
        rows.append(("taSMG_theory_g", theory["summary"].get("taSMG_theory_g", 0.0)))
    return rows


def _range_metric_rows(metrics: dict[str, Any]) -> list[tuple[str, Any]]:
    rows: list[tuple[str, Any]] = []
    for key in (
        "start_s", "end_s", "duration_s", "lever_arm_m", "samples", "rate_hz", "rate_actual_hz",
        "cumulative_origin", "taSMG_range_mps2", "taSMG_range_g", "taSMG_cumulative_mps2", "taSMG_cumulative_g",
    ):
        if key in metrics:
            rows.append((key, metrics[key]))
    for section in ("range", "window", "instant"):
        values = metrics.get(section) or {}
        for key, value in values.items():
            if isinstance(value, (list, dict)):
                value = json.dumps(value, ensure_ascii=False)
            rows.append((f"{section}.{key}", value))
    return rows


def build_report_zip(data: dict[str, Any], spec: dict[str, Any], progress: Optional[Any] = None) -> bytes:
    """Build a self-contained report package (figures + metrics + HTML/MD)."""
    fmt = _fmt(spec.get("format", "png"))
    dpi = max(120, min(1200, int(_to_float(spec.get("dpi"), 300) or 300)))
    base = dict(spec)
    figs: list[tuple[str, bytes]] = []
    entries = [
        ("taSMG-linear", {"type": "taSMG", "log": False}),
        ("taSMG-log", {"type": "taSMG", "log": True}),
        ("axes", {"type": "axes"}),
        ("gvt", {"type": "gvt"}),
    ]
    for index, (name, extra) in enumerate(entries):
        if progress:
            progress(f"Rendering {name} ({index + 1}/{len(entries)})", index / len(entries))
        if name == "taSMG-linear":
            extra["unit"] = spec.get("unit", "g")
        body, _ = render_figure(data, {**base, **extra, "format": fmt, "dpi": dpi})
        figs.append((name, body))
    if progress:
        progress("Packaging report")
    rows = _summary_rows(data)
    metrics = build_range_metrics(data, spec.get("lever_arm", 0.10))
    metric_rows = _range_metric_rows(metrics)
    summary_json = json.dumps(
        dict(rows) | {"summary": data["summary"], "range_metrics": metrics},
        indent=2,
        ensure_ascii=False,
    )
    csv_buf = io.StringIO()
    csv.writer(csv_buf).writerows([("metric", "value"), *rows])
    metrics_csv = io.StringIO()
    csv.writer(metrics_csv).writerows([("metric", "value"), *metric_rows])
    md_lines = [
        "# RPM Gravity Laboratory — Measurement Report", "",
        f"Session: `{data.get('session_label') or data.get('session_id')}`  ",
        f"Range: **{data['start_s']}–{data['end_s']} s**  ",
        f"Cumulative origin: **{data['cumulative_origin']}**  ",
        f"taSMG over range: **{data['summary']['taSMG_range_g']:.6g} g** ({data['summary']['taSMG_range_mps2']:.6g} m/s²)  ",
        f"Coverage: **{data['summary']['coverage_pct']:.2f}%**  ",
        f"Gyro p95: **{data['summary']['gyro_p95_dps']:.2f} °/s**  ",
        f"Regime: **{data['summary']['regime']}**  ",
        f"Lever arm r: **{metrics['lever_arm_m']} m**", "",
        "## Figures", "",
    ]
    for name, body in figs:
        md_lines.append(f"- [{name}.{fmt}](figures/{name}.{fmt})")
    md_lines += ["", "## Metrics", "", "| Metric | Value |", "| --- | --- |"]
    md_lines += [f"| {k} | {v} |" for k, v in rows]
    md_lines += ["", "## Residual gravity engine — selected range", "", "| Metric | Value |", "| --- | --- |"]
    md_lines += [f"| {k} | {v} |" for k, v in metric_rows]
    # Embedded HTML for print/PDF.
    mime = {'png': 'image/png', 'svg': 'image/svg+xml', 'pdf': 'application/pdf'}.get(fmt, 'application/octet-stream')
    images = {name: f"data:{mime};base64,{base64.b64encode(body).decode('ascii')}" for name, body in figs}
    html = f"""<!doctype html><html><head><meta charset="utf-8"><title>RPM Gravity Laboratory — Measurement Report</title>
<style>
body{{font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;color:#1d1d1f;margin:40px auto;max-width:980px;padding:0 24px;line-height:1.5}}
h1{{letter-spacing:-.03em}} h2{{margin-top:28px}} table{{border-collapse:collapse;width:100%;font-size:13px}} td,th{{border-bottom:1px solid #d2d2d7;padding:6px 8px;text-align:left}} img{{width:100%;height:auto;margin:14px 0;border:1px solid #eee}} .muted{{color:#6e6e73}} @media print{{body{{margin:0;max-width:none}}}}
</style></head><body>
<h1>RPM Gravity Laboratory</h1><p class="muted">Measurement report · {data.get('session_label') or data.get('session_id')} · {data['start_s']}–{data['end_s']} s</p>
<h2>Summary</h2><table><tr><th>Metric</th><th>Value</th></tr>{''.join(f'<tr><td>{k}</td><td>{v}</td></tr>' for k,v in rows)}</table>
<h2>Residual gravity engine — selected range</h2><table><tr><th>Metric</th><th>Value</th></tr>{''.join(f'<tr><td>{k}</td><td>{v}</td></tr>' for k,v in metric_rows)}</table>
<h2>Cumulative taSMG (linear)</h2><img src="{images['taSMG-linear']}">
<h2>Cumulative taSMG (log)</h2><img src="{images['taSMG-log']}">
<h2>Three-axis acceleration and angular rate</h2><img src="{images['axes']}">
<h2>Gravity vector trajectory</h2><img src="{images['gvt']}">
</body></html>"""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, body in figs:
            z.writestr(f"figures/{name}.{fmt}", body)
        z.writestr("report.md", "\n".join(md_lines) + "\n")
        z.writestr("report.html", html)
        z.writestr("summary.csv", csv_buf.getvalue())
        z.writestr("summary.json", summary_json)
        z.writestr("range-metrics.csv", metrics_csv.getvalue())
        z.writestr("range-metrics.json", json.dumps(metrics, indent=2, ensure_ascii=False))
    return buf.getvalue()
