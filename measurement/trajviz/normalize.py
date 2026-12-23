"""Flexible CSV row normalization for external RPM/IMU recordings.

The canonical imu_ble CSV schema (AX/AY/AZ with gravity, gX/gY/gZ in deg/s,
t_mono_s, ctl_hex, q_w..q_z) is the internal contract.  External loggers use
different but regular names: ``AX_m_s2``, ``GX_raw``, ``sensor_elapsed_s`` or
``host_elapsed_ns``.  This module maps those columns onto the canonical names
without discarding the original fields.  Existing canonical CSVs are left
unchanged.
"""

from __future__ import annotations

from typing import Any

from .protocol import SCALE_ACCEL, SCALE_GYRO, SCALE_QUAT, VALID_CTL


def _first(row: dict[str, Any], *keys: str, default: Any = None) -> Any:
    for key in keys:
        value = row.get(key)
        if value is None:
            continue
        if isinstance(value, str):
            value = value.strip()
            if value == "":
                continue
        return value
    return default


def _number(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


def _set_number(row: dict[str, Any], key: str, value: Any) -> None:
    number = _number(value)
    if number is not None:
        row[key] = number


def normalize_row(row: dict[str, Any]) -> dict[str, Any]:
    """Return a canonicalized copy of *row*, preserving unknown fields."""
    out = dict(row)

    # ---- time ---------------------------------------------------------
    t = _number(_first(row, "t_mono_s", "t_rel_s", "time_s", "t_s", "elapsed_s", "sensor_elapsed_s"))
    if t is None:
        host_ns = _number(_first(row, "host_elapsed_ns"))
        if host_ns is not None:
            t = host_ns / 1e9
    if t is None:
        sensor_ms = _number(_first(row, "sensor_ms", "dev_ms", "timestamp_ms"))
        if sensor_ms is not None:
            t = sensor_ms / 1000.0
    if t is None:
        host_ms = _number(_first(row, "host_elapsed_ms"))
        if host_ms is not None:
            t = host_ms / 1000.0
    if t is not None:
        out["t_mono_s"] = t

    # ---- device time / frame identity ---------------------------------
    dev = _number(_first(row, "dev_ms", "sensor_ms"))
    if dev is None:
        host_ns = _number(_first(row, "host_elapsed_ns"))
        if host_ns is not None:
            dev = host_ns / 1e6
    if dev is not None:
        out["dev_ms"] = dev
    if not _first(out, "host_iso"):
        host_iso = _first(row, "host_iso", "host_utc", "timestamp_iso", "timestamp")
        if host_iso is not None:
            out["host_iso"] = host_iso
    if not _first(out, "frame_idx"):
        frame_idx = _first(row, "frame_idx", "packet_index", "packet_id")
        if frame_idx is not None:
            out["frame_idx"] = frame_idx

    # ---- valid-frame flag ---------------------------------------------
    ctl = str(_first(row, "ctl_hex", "ctl", "control") or "").strip().lower()
    if not ctl:
        decode = str(_first(row, "decode_status", "status") or "").strip().lower()
        has_data = any(
            _first(row, key) is not None
            for key in ("AX", "AX_m_s2", "accel_x", "A_x", "gX", "GX_raw")
        )
        if decode in ("ok", "valid", "pass") or (not decode and has_data):
            ctl = VALID_CTL
        elif decode:
            ctl = "NON_0X11"
    if ctl:
        out["ctl_hex"] = ctl if ctl.startswith("0x") or ctl == "NON_0X11" else f"0x{int(ctl, 16):04x}" if all(c in "0123456789abcdef" for c in ctl) else ctl

    # ---- with-gravity specific force (AX/AY/AZ) ------------------------
    for axis in ("X", "Y", "Z"):
        value = _number(_first(row, f"A{axis}", f"A{axis}_m_s2", f"accel_{axis.lower()}", f"Accel_{axis}", f"a{axis}_m_s2"))
        if value is None:
            raw = _number(_first(row, f"A{axis}_raw", f"a{axis}_raw"))
            if raw is not None:
                value = raw * SCALE_ACCEL
        if value is None:
            in_g = _number(_first(row, f"A{axis}_g", f"accel_{axis.lower()}_g"))
            if in_g is not None:
                value = in_g * 9.80665
        if value is not None:
            out[f"A{axis}"] = value
        linear = _number(_first(row, f"a{axis}", f"a{axis}_m_s2", f"linear_{axis.lower()}", f"lin_accel_{axis.lower()}"))
        if linear is None:
            raw_linear = _number(_first(row, f"a{axis}_raw"))
            if raw_linear is not None:
                linear = raw_linear * SCALE_ACCEL
        if linear is not None:
            out[f"a{axis}"] = linear

    # ---- gyroscope (deg/s) --------------------------------------------
    for axis in ("X", "Y", "Z"):
        value = _number(_first(row, f"g{axis}", f"gyro_{axis.lower()}", f"Gyro_{axis}", f"g{axis}_dps"))
        if value is None:
            raw = _number(_first(row, f"G{axis}_raw", f"g{axis}_raw"))
            if raw is not None:
                value = raw * SCALE_GYRO
        if value is not None:
            out[f"g{axis}"] = value

    # ---- quaternion ----------------------------------------------------
    q_raw = _first(row, "q_w", "quat_w", "q0")
    if q_raw is None:
        raw = _number(_first(row, "quat_w_raw"))
        if raw is not None:
            q_raw = raw * SCALE_QUAT
    if q_raw is not None:
        out["q_w"] = _number(q_raw) if _number(q_raw) is not None else q_raw
    for axis in ("x", "y", "z"):
        q_value = _first(row, f"q_{axis}", f"quat_{axis}", f"q{axis}")
        if q_value is None:
            raw = _number(_first(row, f"quat_{axis}_raw"))
            if raw is not None:
                q_value = raw * SCALE_QUAT
        if q_value is not None:
            out[f"q_{axis}"] = _number(q_value) if _number(q_value) is not None else q_value

    # ---- auxiliary channels -------------------------------------------
    temp = _number(_first(row, "temp_c", "temperature"))
    if temp is None:
        raw = _number(_first(row, "temperature_raw"))
        if raw is not None:
            temp = raw * 0.01
    if temp is not None:
        out["temp_c"] = temp
    if not _first(out, "pkt_len"):
        pkt = _first(row, "pkt_len", "byte_count")
        if pkt is not None:
            out["pkt_len"] = pkt
    if not _first(out, "tail_len"):
        tail = _first(row, "tail_len")
        if tail is not None:
            out["tail_len"] = tail
    return out
