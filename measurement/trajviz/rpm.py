"""RPM (Random Positioning Machine) microgravity / vector-sphere metrics.

The payload frame rotates with the sensor, so the measured specific-force vector
``A_body`` (which preserves gravity) traces a path on the unit sphere in the
*body frame*.  The time average of that vector is the residual gravity vector:

    residual = || mean(A_body) ||      [m/s^2]

Uniform rotation on a dual-axis RPM drives that average toward zero.  This
module is deliberately independent of the spatial trajectory integrator: RPM
mode must never use dead-reckoned translation.

Coverage is the area-weighted fraction of an 18x36 latitude/longitude sphere
grid reached by the normalized ``A_body`` directions.  Gyroscope statistics and
the observed rotation regime use world-frame angular velocity, so "single-axis"
and "dual-axis" reflect the physical suspension axes rather than body-frame
rolling motion.
"""

from __future__ import annotations

from collections import deque
import math
from typing import Any, Optional, Sequence

GRAVITY_MPS2 = 9.80665

# Metric window for live / streaming calculations.
RPM_WINDOW_S = 10.0

# Equi-angular lat/lon heatmap.  Coverage is weighted by band area.
HEATMAP_LAT_BINS = 18
HEATMAP_LON_BINS = 36
MIN_VECTOR_NORM_MPS2 = 0.1

# Session gyroscope p95 histogram (0..8192 deg/s, 4 deg/s bins).
_GYRO_HIST_MAX_DPS = 8192.0
_GYRO_HIST_BINS = 2048

# Regime classification thresholds on the world-frame angular-velocity
# second-moment matrix.
IDLE_GYRO_P95_DPS = 5.0
SINGLE_AXIS_RATIO = 0.80
DUAL_AXIS_RATIO = 0.93


def _clamp(value: float, low: float, high: float) -> float:
    return low if value < low else high if value > high else value


def _norm3(v: Sequence[float]) -> float:
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def _percentile(values: Sequence[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    k = (len(ordered) - 1) * (p / 100.0)
    low = math.floor(k)
    high = math.ceil(k)
    if low == high:
        return float(ordered[int(k)])
    return float(ordered[low] + (high - k) * (ordered[high] - ordered[low]))


def _eigenvalues_sym3(m: Sequence[float]) -> list[float]:
    """Eigenvalues (descending) of a symmetric 3x3 matrix.

    ``m`` is the upper-triangular row-major second moment
    ``[xx, xy, xz, yy, yz, zz]``, matching :class:`RpmEngine`'s accumulator.
    """
    xx, xy, xz, yy, yz, zz = m
    # Smith / Kopp closed form.  The matrix is real symmetric, so all three
    # eigenvalues are real; clamping the determinant protects acos().
    p1 = xy * xy + xz * xz + yz * yz
    if p1 <= 1e-30:
        return sorted((xx, yy, zz), reverse=True)
    q = (xx + yy + zz) / 3.0
    p2 = (xx - q) ** 2 + (yy - q) ** 2 + (zz - q) ** 2 + 2.0 * p1
    p = math.sqrt(p2 / 6.0)
    if p <= 1e-15:
        return [q, q, q]
    b00 = (xx - q) / p
    b11 = (yy - q) / p
    b22 = (zz - q) / p
    b01 = xy / p
    b02 = xz / p
    b12 = yz / p
    det = (
        b00 * (b11 * b22 - b12 * b12)
        - b01 * (b01 * b22 - b12 * b02)
        + b02 * (b01 * b12 - b11 * b02)
    )
    r = _clamp(det / 2.0, -1.0, 1.0)
    phi = math.acos(r) / 3.0
    eig1 = q + 2.0 * p * math.cos(phi)
    eig3 = q + 2.0 * p * math.cos(phi + 2.0 * math.pi / 3.0)
    eig2 = 3.0 * q - eig1 - eig3
    return sorted((eig1, eig2, eig3), reverse=True)


def regime_from_moment(moment: Sequence[float], gyro_p95_dps: float) -> str:
    """Classify rotation as idle / single-axis / dual-axis / 3-axis.

    ``moment`` is the (unnormalized) second moment of the world-frame angular
    velocity vector.  Using an uncentered second moment preserves the span of
    the physical rotation axes even when the platform reverses direction.
    """
    if gyro_p95_dps < IDLE_GYRO_P95_DPS:
        return "idle"
    trace = moment[0] + moment[3] + moment[5]
    if trace <= 1e-9:
        return "idle"
    eigenvalues = _eigenvalues_sym3(moment)
    first = eigenvalues[0] / trace
    first_two = (eigenvalues[0] + eigenvalues[1]) / trace
    if first >= SINGLE_AXIS_RATIO:
        return "single_axis"
    if first_two >= DUAL_AXIS_RATIO:
        return "dual_axis"
    return "three_axis"


class RpmEngine:
    """Streaming RPM metrics; one instance per live/replay analyser or segment."""

    def __init__(self, window_s: float = RPM_WINDOW_S):
        self.window_s = max(0.5, float(window_s))
        self.lat_bins = HEATMAP_LAT_BINS
        self.lon_bins = HEATMAP_LON_BINS
        self._weights = self._build_weights()
        self._weight_total = sum(self._weights)

        self._window: deque[tuple[float, Optional[tuple[float, float, float]], float, Optional[int], float, Optional[tuple[float, float, float]]]] = deque()
        self._session_counts = [0] * (self.lat_bins * self.lon_bins)

        self.samples = 0
        self.first_t: Optional[float] = None
        self.last_t: Optional[float] = None
        self._a_count = 0
        self._a_sum = [0.0, 0.0, 0.0]
        self._a_norm_sum = 0.0
        self._gyro_count = 0
        self._gyro_norm_sum = 0.0
        self._gyro_sq_sum = 0.0
        self._gyro_max = 0.0
        self._gyro_hist = [0] * _GYRO_HIST_BINS
        self._gyro_moment = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]
        self._last_a: Optional[tuple[float, float, float]] = None
        self._last_a_norm: Optional[float] = None
        self._last_gyro_norm: Optional[float] = None

    def _build_weights(self) -> list[float]:
        weights = []
        for lat_index in range(self.lat_bins):
            lat_low = -math.pi / 2.0 + lat_index * math.pi / self.lat_bins
            lat_high = -math.pi / 2.0 + (lat_index + 1) * math.pi / self.lat_bins
            weight = math.sin(lat_high) - math.sin(lat_low)
            weights.extend([weight] * self.lon_bins)
        return weights

    def _cell(self, a_body: Sequence[float]) -> Optional[int]:
        magnitude = _norm3(a_body)
        if magnitude < MIN_VECTOR_NORM_MPS2:
            return None
        z = _clamp(a_body[2] / magnitude, -1.0, 1.0)
        lat = math.asin(z)
        lon = math.atan2(a_body[1], a_body[0])
        lat_index = int((lat + math.pi / 2.0) / math.pi * self.lat_bins)
        lon_index = int((lon + math.pi) / (2.0 * math.pi) * self.lon_bins)
        lat_index = max(0, min(self.lat_bins - 1, lat_index))
        lon_index = max(0, min(self.lon_bins - 1, lon_index))
        return lat_index * self.lon_bins + lon_index

    def _heatmap_cell(self, cell: int) -> tuple[float, float, float]:
        lat_index, lon_index = divmod(cell, self.lon_bins)
        lat = -math.pi / 2.0 + (lat_index + 0.5) * math.pi / self.lat_bins
        lon = -math.pi + (lon_index + 0.5) * 2.0 * math.pi / self.lon_bins
        cos_lat = math.cos(lat)
        return (cos_lat * math.cos(lon), cos_lat * math.sin(lon), math.sin(lat))

    def add_sample(
        self,
        t: float,
        a_body: Optional[Sequence[float]],
        gyro_norm: Optional[float],
        gyro_world: Optional[Sequence[float]],
    ) -> None:
        """Feed one valid sample.  Missing physical blocks are tolerated."""
        if t is None or not math.isfinite(float(t)):
            return
        t = float(t)
        if self.first_t is None:
            self.first_t = t
        self.last_t = t
        self.samples += 1
        if self.last_t is not None:
            # Keep the rolling window bounded even before a snapshot is taken.
            cutoff = t - self.window_s
            while self._window and self._window[0][0] < cutoff:
                self._window.popleft()

        a_vec: Optional[tuple[float, float, float]] = None
        a_norm_value = 0.0
        cell: Optional[int] = None
        if a_body is not None and len(a_body) >= 3:
            values = (float(a_body[0]), float(a_body[1]), float(a_body[2]))
            if all(math.isfinite(v) for v in values):
                a_vec = values
                a_norm_value = _norm3(values)
                self._a_count += 1
                self._a_sum[0] += values[0]
                self._a_sum[1] += values[1]
                self._a_sum[2] += values[2]
                self._a_norm_sum += a_norm_value
                cell = self._cell(values)
                if cell is not None:
                    self._session_counts[cell] += 1
                self._last_a = values
                self._last_a_norm = a_norm_value

        gyro_values: Optional[tuple[float, float, float]] = None
        gyro_value, gyro_norm_value = 0.0, 0.0
        if gyro_norm is not None and math.isfinite(float(gyro_norm)):
            gyro_value = abs(float(gyro_norm))
            if gyro_value > 0.0 or gyro_world is not None:
                gyro_norm_value = gyro_value
                self._gyro_count += 1
                self._gyro_norm_sum += gyro_value
                self._gyro_sq_sum += gyro_value * gyro_value
                self._gyro_max = max(self._gyro_max, gyro_value)
                index = min(_GYRO_HIST_BINS - 1, int(gyro_value / _GYRO_HIST_MAX_DPS * _GYRO_HIST_BINS))
                self._gyro_hist[index] += 1
                self._last_gyro_norm = gyro_value
                if gyro_world is not None and len(gyro_world) >= 3:
                    gw = (float(gyro_world[0]), float(gyro_world[1]), float(gyro_world[2]))
                    if all(math.isfinite(v) for v in gw):
                        gyro_values = gw
                        self._gyro_moment[0] += gw[0] * gw[0]
                        self._gyro_moment[1] += gw[0] * gw[1]
                        self._gyro_moment[2] += gw[0] * gw[2]
                        self._gyro_moment[3] += gw[1] * gw[1]
                        self._gyro_moment[4] += gw[1] * gw[2]
                        self._gyro_moment[5] += gw[2] * gw[2]

        self._window.append((t, a_vec, a_norm_value, cell, gyro_norm_value, gyro_values))

    def _coverage(self, counts: Sequence[int]) -> float:
        if self._weight_total <= 0:
            return 0.0
        covered = 0.0
        for count, weight in zip(counts, self._weights):
            if count > 0:
                covered += weight
        return 100.0 * covered / self._weight_total

    def _window_metrics(self) -> dict[str, Any]:
        cutoff = (self.last_t if self.last_t is not None else 0.0) - self.window_s
        while self._window and self._window[0][0] < cutoff:
            self._window.popleft()

        span = 0.0
        if self._window:
            span = max(0.0, self._window[-1][0] - self._window[0][0])

        a_sum = [0.0, 0.0, 0.0]
        a_count = 0
        a_norms: list[float] = []
        gyro_norms: list[float] = []
        gyro_world_sum = [0.0, 0.0, 0.0]
        gyro_world_count = 0
        gyro_moment = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]
        covered: set[int] = set()
        for _, a_vec, a_norm_value, cell, gyro_norm_value, gyro_world in self._window:
            if a_vec is not None:
                a_sum[0] += a_vec[0]
                a_sum[1] += a_vec[1]
                a_sum[2] += a_vec[2]
                a_count += 1
                a_norms.append(a_norm_value)
                if cell is not None:
                    covered.add(cell)
            if gyro_norm_value > 0.0 or gyro_world is not None:
                gyro_norms.append(gyro_norm_value)
                if gyro_world is not None:
                    gyro_world_sum[0] += gyro_world[0]
                    gyro_world_sum[1] += gyro_world[1]
                    gyro_world_sum[2] += gyro_world[2]
                    gyro_world_count += 1
                    gyro_moment[0] += gyro_world[0] * gyro_world[0]
                    gyro_moment[1] += gyro_world[0] * gyro_world[1]
                    gyro_moment[2] += gyro_world[0] * gyro_world[2]
                    gyro_moment[3] += gyro_world[1] * gyro_world[1]
                    gyro_moment[4] += gyro_world[1] * gyro_world[2]
                    gyro_moment[5] += gyro_world[2] * gyro_world[2]

        residual_vec = [a_sum[i] / a_count for i in range(3)] if a_count else [0.0, 0.0, 0.0]
        residual_norm = _norm3(residual_vec)
        gyro_mean = sum(gyro_norms) / len(gyro_norms) if gyro_norms else 0.0
        gyro_p95 = _percentile(gyro_norms, 95)
        gyro_max = max(gyro_norms) if gyro_norms else 0.0
        covered_weight = sum(self._weights[cell] for cell in covered)
        coverage = 100.0 * covered_weight / self._weight_total if self._weight_total else 0.0
        return {
            "window_s": round(span, 3),
            "samples": len(self._window),
            "residual_g_vector": [round(v, 4) for v in residual_vec],
            "residual_g_norm": round(residual_norm, 5),
            "residual_g_ratio": round(residual_norm / GRAVITY_MPS2, 6),
            "coverage_pct": round(coverage, 2),
            "gyro_mean_dps": round(gyro_mean, 2),
            "gyro_p95_dps": round(gyro_p95, 2),
            "gyro_max_dps": round(gyro_max, 2),
            "abs_A_mean": round(sum(a_norms) / len(a_norms), 4) if a_norms else 0.0,
            "abs_A_p95": round(_percentile(a_norms, 95), 4) if a_norms else 0.0,
            "regime": regime_from_moment(gyro_moment, gyro_p95),
            "gyro_world_mean_dps": [round(v / gyro_world_count, 3) for v in gyro_world_sum] if gyro_world_count else [0.0, 0.0, 0.0],
        }

    def _session_gyro_p95(self) -> float:
        if self._gyro_count <= 0:
            return 0.0
        target = 0.95 * (self._gyro_count - 1)
        cumulative = 0
        for index, count in enumerate(self._gyro_hist):
            cumulative += count
            if cumulative > target:
                return (index + 0.5) * _GYRO_HIST_MAX_DPS / _GYRO_HIST_BINS
        return _GYRO_HIST_MAX_DPS

    def _session_metrics(self) -> dict[str, Any]:
        residual_vec = [self._a_sum[i] / self._a_count for i in range(3)] if self._a_count else [0.0, 0.0, 0.0]
        residual_norm = _norm3(residual_vec)
        coverage = self._coverage(self._session_counts)
        gyro_mean = self._gyro_norm_sum / self._gyro_count if self._gyro_count else 0.0
        gyro_rms = math.sqrt(self._gyro_sq_sum / self._gyro_count) if self._gyro_count else 0.0
        gyro_p95 = self._session_gyro_p95()
        return {
            "samples": self.samples,
            "duration_s": round((self.last_t or 0.0) - (self.first_t or 0.0), 3),
            "residual_g_vector": [round(v, 4) for v in residual_vec],
            "residual_g_norm": round(residual_norm, 5),
            "residual_g_ratio": round(residual_norm / GRAVITY_MPS2, 6),
            "coverage_pct": round(coverage, 2),
            "abs_A_mean": round(self._a_norm_sum / self._a_count, 4) if self._a_count else 0.0,
            "gyro_mean_dps": round(gyro_mean, 2),
            "gyro_rms_dps": round(gyro_rms, 2),
            "gyro_p95_dps": round(gyro_p95, 2),
            "gyro_max_dps": round(self._gyro_max, 2),
            "regime": regime_from_moment(self._gyro_moment, gyro_p95),
            "a_samples": self._a_count,
            "gyro_samples": self._gyro_count,
        }

    def snapshot(self, include_heatmap: bool = True) -> dict[str, Any]:
        window = self._window_metrics()
        session = self._session_metrics()
        instant = {
            "abs_A": round(self._last_a_norm, 5) if self._last_a_norm is not None else None,
            "abs_gyro": round(self._last_gyro_norm, 3) if self._last_gyro_norm is not None else None,
            "A_body": [round(v, 4) for v in self._last_a] if self._last_a is not None else None,
        }
        result: dict[str, Any] = {
            "window_s_target": self.window_s,
            "window": window,
            "session": session,
            "instant": instant,
        }
        if include_heatmap:
            result["heatmap"] = {
                "lat_bins": self.lat_bins,
                "lon_bins": self.lon_bins,
                "counts": list(self._session_counts),
            }
        return result

    def session_metrics(self) -> dict[str, Any]:
        return self._session_metrics()
