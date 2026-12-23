"""Inertial trajectory and physical metric pipeline shared by live and replay.

Orientation comes from the sensor quaternion (body -> world).  The world frame
is Z-up, matching the device's roll/pitch/yaw convention and Three.js world
coordinates.  Linear acceleration is obtained by rotating the measured
specific force into the world frame and removing gravity:

    a_world = R(q) @ A_body + [0, 0, -g]

The sensor's ``aX/aY/aZ`` channel is already gravity-compensated by the device
and is used only as a fallback for the spatial trajectory.  The RPM engine uses
the with-gravity ``A_body`` directly.  No activity or gait classifier is used.

Trajectory integration deliberately uses no external positioning.  Velocity is
decayed continuously and the ZUPT state (gyro + dynamic acceleration below
threshold for a short dwell) clamps velocity to zero.  The resulting path is a
relative dead-reckoned trajectory, not a surveyed position.  RPM mode ignores
this translation by design and locks displacement at the origin.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
import math
import time
from typing import Any, Iterable, Optional, Sequence

from .protocol import EXPECTED_CTL, EXPECTED_VALID_LEN
from .rpm import RpmEngine

GRAVITY_MPS2 = 9.80665

# ---------------------------------------------------------------------------
# ZUPT / integrator tuning.  These are the single authoritative thresholds.
# ---------------------------------------------------------------------------
# Instantaneous stationarity test.  A short dwell keeps accidental low-gyro
# moments during real translation from zeroing velocity.  A slowly rotating but
# non-translating sensor is still allowed to zero translational velocity.
ZUPT_GYRO_DPS = 20.0
ZUPT_ACC_MPS2 = 0.5
ZUPT_DWELL_S = 0.12
# Continuous velocity decay.  This is an inertial-only heading/scale stabiliser,
# not a physical drag model.
VELOCITY_DECAY_TAU_S = 1.6
MAX_SPEED_MPS = 20.0
# A dropped-device-time interval is never integrated with the last acceleration;
# at most this much dead-reckoning is extrapolated and marked as a drop segment.
MAX_GAP_PREDICT_S = 0.25
GAP_FACTOR = 2.5

# Spatial trail colours.  Activity classification was intentionally removed;
# segments are coloured by observable state only.
COLOR_BY_STATE = {
    "motion": "#38bdf8",
    "stationary": "#94a3b8",
    "impact": "#ef4444",
    "drop": "#facc15",
}

# Instantaneous impact colour override (not an activity label).
IMPACT_GYRO_DPS = 400.0
IMPACT_ACC_MPS2 = 10.0


def clamp(value: float, low: float, high: float) -> float:
    return low if value < low else high if value > high else value


def to_float(value: Any, default: Optional[float] = 0.0) -> Optional[float]:
    if value is None or value == "":
        return default
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(result):
        return default
    return result


def normalize_quaternion(q: Iterable[float]) -> tuple[Optional[list[float]], float]:
    """Return a unit quaternion and the original norm, or (None, norm).

    Applied to every valid sample.  This is the only quaternion-normalisation
    site used by the web application.
    """
    raw = [float(v) for v in q]
    norm = math.sqrt(sum(v * v for v in raw))
    if not math.isfinite(norm) or norm < 1e-6:
        return None, norm
    return [v / norm for v in raw], norm


def rotate_by_quaternion(q: Sequence[float], v: Sequence[float]) -> list[float]:
    """Rotate a body-frame vector into the world frame using q=(w,x,y,z)."""
    w, x, y, z = q
    vx, vy, vz = v
    # Standard quaternion rotation matrix, body -> world.  A unit q is required.
    r00 = 1.0 - 2.0 * (y * y + z * z)
    r01 = 2.0 * (x * y - w * z)
    r02 = 2.0 * (x * z + w * y)
    r10 = 2.0 * (x * y + w * z)
    r11 = 1.0 - 2.0 * (x * x + z * z)
    r12 = 2.0 * (y * z - w * x)
    r20 = 2.0 * (x * z - w * y)
    r21 = 2.0 * (y * z + w * x)
    r22 = 1.0 - 2.0 * (x * x + y * y)
    return [
        r00 * vx + r01 * vy + r02 * vz,
        r10 * vx + r11 * vy + r12 * vz,
        r20 * vx + r21 * vy + r22 * vz,
    ]


def to_euler(q: Sequence[float]) -> tuple[float, float, float]:
    """roll/pitch/yaw in degrees, for diagnostics and coordinate verification."""
    w, x, y, z = q
    roll = math.degrees(math.atan2(2.0 * (w * x + y * z), 1.0 - 2.0 * (x * x + y * y)))
    pitch = math.degrees(math.asin(clamp(2.0 * (w * y - z * x), -1.0, 1.0)))
    yaw = math.degrees(math.atan2(2.0 * (w * z + x * y), 1.0 - 2.0 * (y * y + z * z)))
    return roll, pitch, yaw


@dataclass
class PipelineConfig:
    rate_hz: float = 100.0
    report_tag: int = EXPECTED_CTL
    rpm_window_s: float = 10.0
    gravity_mps2: float = GRAVITY_MPS2

    def validate(self) -> "PipelineConfig":
        if not (1.0 <= self.rate_hz <= 1000.0):
            raise ValueError("rate_hz must be between 1 and 1000")
        if self.rpm_window_s <= 0:
            raise ValueError("rpm_window_s must be positive")
        return self


class MotionPipeline:
    """Stateful per-stream inertial processor.

    Feed each CSV/parsed row with :meth:`observe_row`.  Complete 0x0fff frames
    return a compact, JSON-safe frame for SSE; malformed rows increment counters
    and return None.  One instance is intentionally single-threaded and is owned
    by a live source thread or a replay worker.
    """

    def __init__(self, config: Optional[PipelineConfig] = None):
        self.config = (config or PipelineConfig()).validate()
        self._period_s = 1.0 / self.config.rate_hz
        self._gap_threshold_ms = 1000.0 / self.config.rate_hz * GAP_FACTOR
        self._valid_ctl = f"0x{self.config.report_tag:04x}"

        self.seq = 0
        self.first_t: Optional[float] = None
        self.last_t: Optional[float] = None
        self.last_dev_ms: Optional[int] = None
        self.last_frame_t: Optional[float] = None
        self.last_frame_t_rel: Optional[float] = None

        # Orientation / trajectory state.
        self.q = [1.0, 0.0, 0.0, 0.0]
        self.q_raw_norm = 1.0
        self.q_valid = False
        self.pos = [0.0, 0.0, 0.0]
        self.vel = [0.0, 0.0, 0.0]
        self.path_length_m = 0.0
        self.max_speed_mps = 0.0
        self.zupt_active = False
        self.zupt_events = 0
        self.zupt_frames = 0
        self._still_s = 0.0

        # RPM metrics / vector-sphere statistics, independent of translation.
        self.rpm = RpmEngine(self.config.rpm_window_s)

        # Device metadata / current measurement values.
        self.battery_pct: Optional[float] = None
        self.temp_c: Optional[float] = None
        self.last_raw: dict[str, Any] = {}

        # Quality counters.
        self.counters = {
            "received_frames": 0,
            "valid_frames": 0,
            "invalid_frames": 0,
            "length_anomalies": 0,
            "gap_events": 0,
            "missing_packets": 0,
            "quat_rejected": 0,
            "dev_resets": 0,
            "time_resets": 0,
            "zupt_events": 0,
            "zupt_frames": 0,
        }
        self._rate_times: deque[float] = deque()

    # -- public API ---------------------------------------------------------
    def observe_row(self, row: dict[str, Any], wall_time: Optional[float] = None) -> Optional[dict[str, Any]]:
        """Process one parsed row.  Returns a frame dict for a valid frame."""
        del wall_time  # arrival time is not needed for integration; source t is used
        self.counters["received_frames"] += 1

        ctl = self._ctl_string(row.get("ctl_hex"))
        if ctl != self._valid_ctl:
            self.counters["invalid_frames"] += 1
            return None

        self.counters["valid_frames"] += 1

        pkt_len = self._as_int(row.get("pkt_len"))
        if pkt_len is not None and pkt_len != EXPECTED_VALID_LEN:
            self.counters["length_anomalies"] += 1

        t_abs = to_float(row.get("t_mono_s"), default=None)
        if t_abs is None:
            # Parsed live packets always provide t_mono_s; CSV rows should too.
            t_abs = time.monotonic()
        if self.first_t is None:
            self.first_t = t_abs
        t_rel = t_abs - self.first_t

        if self.last_t is not None and t_abs < self.last_t:
            self.counters["time_resets"] += 1
        self._update_rate_window(t_abs)

        # Measurement blocks.  A block counts as present only if all 3 axes are.
        gyro = self._vector(row, ("gX", "gY", "gZ"), 0.0)
        acc_dyn = self._vector(row, ("aX", "aY", "aZ"), 0.0)
        acc_specific = self._vector_or_none(row, ("AX", "AY", "AZ"))
        quat_raw = self._vector_or_none(row, ("q_w", "q_x", "q_y", "q_z"))
        has_gyro = gyro is not None
        has_acc = acc_dyn is not None
        has_specific = acc_specific is not None

        gyro_norm = norm3(gyro) if gyro is not None else 0.0
        acc_norm = norm3(acc_dyn) if acc_dyn is not None else 0.0

        # Every sample: normalise q, reject degenerate input, and maintain a
        # sign-continuous quaternion (q and -q are the same rotation).
        q_ok = False
        q_norm = self.q_raw_norm
        if quat_raw is not None:
            normalized, q_norm = normalize_quaternion(quat_raw)
            if normalized is not None:
                if self.q_valid and _dot4(normalized, self.q) < 0.0:
                    normalized = [-v for v in normalized]
                self.q = normalized
                self.q_raw_norm = q_norm
                q_ok = True
                self.q_valid = True
            else:
                self.counters["quat_rejected"] += 1
        else:
            self.counters["quat_rejected"] += 1
        if not q_ok:
            q_norm = self.q_raw_norm

        self.last_raw = self._raw_record(row)
        battery = to_float(row.get("battery_pct"), default=None)
        if battery is not None:
            self.battery_pct = battery
        temp = to_float(row.get("temp_c"), default=None)
        if temp is not None:
            self.temp_c = temp

        # RPM metrics consume the with-gravity specific force and the
        # world-frame angular velocity.  This runs in every UI mode so memory
        # of the body-frame vector sphere survives Spatial <-> RPM switches.
        gyro_world = rotate_by_quaternion(self.q, gyro) if (q_ok and has_gyro) else None
        self.rpm.add_sample(
            t_abs,
            acc_specific if has_specific else None,
            gyro_norm if has_gyro else None,
            gyro_world,
        )

        # ---- timing and gap detection ------------------------------------
        dt_host = None
        if self.last_t is not None:
            delta_host = t_abs - self.last_t
            if delta_host > 0:
                dt_host = delta_host

        dev_ms = self._as_int(row.get("dev_ms"))
        dev_delta_ms: Optional[float] = None
        if dev_ms is not None:
            if self.last_dev_ms is not None:
                raw_delta = dev_ms - self.last_dev_ms
                if raw_delta < -(2**31):
                    raw_delta += 2**32
                if raw_delta < 0:
                    self.counters["dev_resets"] += 1
                elif raw_delta > 0:
                    dev_delta_ms = float(raw_delta)
            self.last_dev_ms = dev_ms

        drop = False
        gap_missing = 0
        dt_use: Optional[float] = None
        if self.last_t is not None:
            if dev_delta_ms is not None:
                if dev_delta_ms > self._gap_threshold_ms:
                    drop = True
                    gap_missing = max(1, int(round(dev_delta_ms / (self._period_s * 1000.0))) - 1)
                    self.counters["gap_events"] += 1
                    self.counters["missing_packets"] += gap_missing
                    dt_use = min(dev_delta_ms / 1000.0, MAX_GAP_PREDICT_S)
                    self._still_s = 0.0
                    self.zupt_active = False
                else:
                    dt_use = dev_delta_ms / 1000.0
            elif dt_host is not None:
                # No device clock (partial data): use host time, but treat a
                # clear host-time hole the same way as a device-time drop.
                if dt_host > self._period_s * GAP_FACTOR * 2.0:
                    drop = True
                    gap_missing = max(1, int(round(dt_host / self._period_s)) - 1)
                    self.counters["gap_events"] += 1
                    self.counters["missing_packets"] += gap_missing
                    dt_use = min(dt_host, MAX_GAP_PREDICT_S)
                    self._still_s = 0.0
                    self.zupt_active = False
                else:
                    dt_use = dt_host

            if dt_use is not None:
                dt_use = clamp(dt_use, 0.0, 0.5)

        # ---- ZUPT detection -------------------------------------------------
        still_measurement = bool(
            has_gyro
            and has_acc
            and gyro_norm < ZUPT_GYRO_DPS
            and acc_norm < ZUPT_ACC_MPS2
        )
        if dt_use is not None and dt_use > 0.0 and not drop:
            if still_measurement:
                self._still_s += dt_use
                was_active = self.zupt_active
                if self._still_s >= ZUPT_DWELL_S:
                    self.zupt_active = True
                    if not was_active:
                        self.counters["zupt_events"] += 1
            else:
                self._still_s = 0.0
                self.zupt_active = False

        # ---- gravity removal and integration --------------------------------
        world_accel = [0.0, 0.0, 0.0]
        # Do not inject current specific force into the trajectory with a stale
        # orientation.  If this sample has no valid quaternion, hold velocity
        # with decay instead (and report quat_rejected).
        can_rotate = q_ok
        motion_available = can_rotate and (has_specific or has_acc)

        if can_rotate and (has_specific or has_acc):
            if has_specific:
                # R(q) * A_specific + gravity_world.  At rest A_specific equals
                # -R^T * gravity_world, so the result is zero before noise.
                rotated = rotate_by_quaternion(self.q, acc_specific)
                world_accel = [
                    rotated[0],
                    rotated[1],
                    rotated[2] - self.config.gravity_mps2,
                ]
            else:
                # Fallback: aX/aY/aZ are already gravity-compensated (body frame).
                world_accel = rotate_by_quaternion(self.q, acc_dyn)

        if self.last_t is not None and dt_use is not None and dt_use > 0.0:
            if drop:
                # We do not trust unknown acceleration across a hole.  Extrapolate
                # only a short, strongly decayed velocity interval; the resulting
                # segment is marked yellow as a drop jump.
                self._decay_only(dt_use, extra_damping=0.5)
            elif self.zupt_active:
                self.vel = [0.0, 0.0, 0.0]
            elif not motion_available:
                # Missing orientation/acceleration block: hold velocity only with
                # decay, never inject unrotated acceleration.
                self._decay_only(dt_use, extra_damping=0.5)
            else:
                self._integrate(world_accel, dt_use)
        elif self.zupt_active:
            self.vel = [0.0, 0.0, 0.0]

        if self.zupt_active:
            self.counters["zupt_frames"] += 1

        # ---- spatial trail colour -------------------------------------------
        impact = bool(
            (has_gyro and gyro_norm >= IMPACT_GYRO_DPS)
            or (has_acc and acc_norm >= IMPACT_ACC_MPS2)
        )
        if drop:
            color_state = "drop"
        elif impact:
            color_state = "impact"
        elif self.zupt_active:
            color_state = "stationary"
        else:
            color_state = "motion"

        self.seq += 1
        self.last_t = t_abs
        self.last_frame_t = t_abs
        self.last_frame_t_rel = t_rel
        self.max_speed_mps = max(self.max_speed_mps, norm3(self.vel))

        frame = {
            "seq": self.seq,
            "t": round(t_abs, 6),
            "t_rel": round(t_rel, 4),
            "dt_ms": None if dt_use is None else round(dt_use * 1000.0, 2),
            "dev_delta_ms": None if dev_delta_ms is None else round(dev_delta_ms, 2),
            "gap_missing": int(gap_missing),
            "q": [round(v, 6) for v in self.q],
            "q_norm": round(q_norm, 6),
            "q_ok": bool(q_ok),
            "pos": [round(v, 4) for v in self.pos],
            "vel": [round(v, 4) for v in self.vel],
            "acc_world": [round(v, 3) for v in world_accel],
            "body_A": [round(v, 5) for v in acc_specific] if has_specific else None,
            "body_a": [round(v, 5) for v in acc_dyn] if has_acc else None,
            "body_gyro": [round(v, 4) for v in gyro] if has_gyro else None,
            "abs_A": round(norm3(acc_specific), 4) if has_specific else None,
            "gyro_norm": round(gyro_norm, 2),
            "acc_dyn_norm": round(acc_norm, 3),
            "impact": impact,
            "drop": bool(drop),
            "color_state": color_state,
            "color": COLOR_BY_STATE[color_state],
            "zupt": bool(self.zupt_active),
            "speed_mps": round(norm3(self.vel), 3),
            "path_length_m": round(self.path_length_m, 3),
            "displacement_m": round(norm3(self.pos), 3),
            "raw": self.last_raw,
        }
        return frame

    # -- snapshots -----------------------------------------------------------
    def snapshot(self) -> dict[str, Any]:
        seq = self.seq
        return {
            "seq": seq,
            "position": [round(v, 4) for v in self.pos],
            "velocity": [round(v, 4) for v in self.vel],
            "speed_mps": round(norm3(self.vel), 3),
            "path_length_m": round(self.path_length_m, 3),
            "displacement_m": round(norm3(self.pos), 3),
            "q": [round(v, 6) for v in self.q],
            "q_norm": round(self.q_raw_norm, 6),
            "zupt_active": bool(self.zupt_active),
            "still_s": round(self._still_s, 3),
            "battery_pct": self.battery_pct,
            "temp_c": self.temp_c,
            "rate_expected_hz": self.config.rate_hz,
            "rate_actual_hz": self._actual_rate(),
            "last_t": self.last_frame_t,
            "last_t_rel": self.last_frame_t_rel,
            "first_t": self.first_t,
            "max_speed_mps": round(self.max_speed_mps, 3),
            "quality": dict(self.counters),
            "zupt_frames": self.counters["zupt_frames"],
            "zupt_events": self.counters["zupt_events"],
            "rpm": self.rpm.snapshot(),
            "last_raw": self.last_raw,
        }

    @property
    def quality(self) -> dict[str, int]:
        return self.counters

    # -- internals -----------------------------------------------------------
    @staticmethod
    def _ctl_string(value: Any) -> str:
        if isinstance(value, str):
            return value.strip().lower()
        if isinstance(value, int):
            return f"0x{value & 0xFFFF:04x}"
        try:
            return f"0x{int(value) & 0xFFFF:04x}"
        except (TypeError, ValueError):
            return ""

    @staticmethod
    def _as_int(value: Any) -> Optional[int]:
        if value is None or value == "":
            return None
        try:
            if isinstance(value, float) and not math.isfinite(value):
                return None
            return int(float(value))
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _vector(row: dict[str, Any], keys: tuple[str, ...], default: float) -> Optional[list[float]]:
        values = []
        for key in keys:
            if key not in row or row.get(key) in ("", None):
                return None
            val = to_float(row.get(key), default=None)
            if val is None:
                return None
            values.append(val)
        return values

    @classmethod
    def _vector_or_none(cls, row: dict[str, Any], keys: tuple[str, ...]) -> Optional[list[float]]:
        return cls._vector(row, keys, 0.0)

    @staticmethod
    def _raw_record(row: dict[str, Any]) -> dict[str, Any]:
        """Keep every input column, converting numeric strings and preserving
        extra CSV/JSON fields.  This is what the UI raw-channels card and the
        lossless SSE frame payload consume."""
        record: dict[str, Any] = {}
        for key, value in row.items():
            if value is None:
                record[key] = ""
                continue
            if isinstance(value, bool):
                record[key] = int(value)
                continue
            if isinstance(value, (int, float)):
                record[key] = value if math.isfinite(float(value)) else ""
                continue
            text = str(value)
            if text == "":
                record[key] = ""
                continue
            try:
                number = float(text)
            except ValueError:
                record[key] = text
                continue
            if not math.isfinite(number):
                record[key] = text
            elif text.lstrip("+-").isdigit():
                record[key] = int(text)
            else:
                record[key] = number
        return record

    def _update_rate_window(self, t_abs: float) -> None:
        self._rate_times.append(t_abs)
        while len(self._rate_times) > 1 and (t_abs - self._rate_times[0]) > 1.0:
            self._rate_times.popleft()

    def _actual_rate(self) -> float:
        if len(self._rate_times) < 2:
            return 0.0
        span = self._rate_times[-1] - self._rate_times[0]
        if span <= 0:
            return 0.0
        return (len(self._rate_times) - 1) / span

    def _decay_only(self, dt: float, extra_damping: float = 0.5) -> None:
        decay = math.exp(-dt / VELOCITY_DECAY_TAU_S) * extra_damping
        old = self.vel
        new = [v * decay for v in old]
        self._clamp_velocity(new)
        old_pos = list(self.pos)
        for i in range(3):
            self.pos[i] += 0.5 * (old[i] + new[i]) * dt
        self.vel = new
        self._after_position_change(old_pos)

    def _integrate(self, acceleration: Sequence[float], dt: float) -> None:
        decay = math.exp(-dt / VELOCITY_DECAY_TAU_S)
        old = self.vel
        new = [(old[i] + acceleration[i] * dt) * decay for i in range(3)]
        self._clamp_velocity(new)
        old_pos = list(self.pos)
        for i in range(3):
            self.pos[i] += 0.5 * (old[i] + new[i]) * dt
        self.vel = new
        self._after_position_change(old_pos)

    def _clamp_velocity(self, vel: list[float]) -> None:
        speed = norm3(vel)
        if not math.isfinite(speed):
            vel[:] = [0.0, 0.0, 0.0]
            return
        if speed > MAX_SPEED_MPS:
            scale = MAX_SPEED_MPS / speed
            vel[:] = [v * scale for v in vel]

    def _after_position_change(self, old_pos: Sequence[float]) -> None:
        if not all(math.isfinite(v) for v in self.pos):
            self.pos = list(old_pos)
            self.vel = [0.0, 0.0, 0.0]
            return
        step = math.dist(old_pos, self.pos)
        if math.isfinite(step) and step > 0:
            self.path_length_m += step


def norm3(v: Iterable[float]) -> float:
    return math.sqrt(sum(x * x for x in v))


def _dot4(a: Sequence[float], b: Sequence[float]) -> float:
    return sum(x * y for x, y in zip(a, b))
