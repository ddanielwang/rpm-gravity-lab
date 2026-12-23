"""Historical CSV replay source and session discovery."""

from __future__ import annotations

import csv
import json
import logging
from pathlib import Path
import queue
import statistics
import threading
import time
from typing import Any, Optional

from .pipeline import MotionPipeline, PipelineConfig, to_float
from .protocol import VALID_CTL
from .normalize import normalize_row

LOG = logging.getLogger("trajviz.replay")

LONG_GAP_S = 2.0
LONG_GAP_PLAY_S = 0.6

PUBLIC_SESSION_FIELDS = (
    "id", "label", "rel_dir", "rate_hz", "meta_rate_hz", "duration_s", "rows",
    "valid_frames", "invalid_frames", "report_tag", "duration_requested_s",
    "size_bytes", "mtime", "modified_iso",
)


def public_session(entry: dict[str, Any]) -> dict[str, Any]:
    """Return the browser-facing subset (never expose the host filesystem path)."""
    return {key: entry.get(key) for key in PUBLIC_SESSION_FIELDS if key in entry}


# ---------------------------------------------------------------------------
# Session catalog
# ---------------------------------------------------------------------------
class SessionCatalog:
    """Discover rpm_logs/**/imu_data.csv and cache lightweight summaries."""

    def __init__(self, root: Path, refresh_interval_s: float = 2.0):
        self.root = Path(root).resolve()
        self.refresh_interval_s = refresh_interval_s
        self._lock = threading.Lock()
        self._entries: list[dict[str, Any]] = []
        self._by_id: dict[str, dict[str, Any]] = {}
        self._cache_at = 0.0
        self._summary_cache: dict[tuple[str, int, int], dict[str, Any]] = {}

    def list(self, force: bool = False) -> list[dict[str, Any]]:
        with self._lock:
            now = time.monotonic()
            if force or not self._cache_at or (now - self._cache_at) > self.refresh_interval_s:
                self._refresh_locked()
            return [dict(item) for item in self._entries]

    def payload(self, force: bool = False) -> dict[str, Any]:
        entries = [public_session(item) for item in self.list(force=force)]
        return {
            "sessions": entries,
            "default_id": entries[0]["id"] if entries else None,
        }

    def get(self, session_id: str) -> Optional[dict[str, Any]]:
        if not session_id:
            return None
        self.list()
        with self._lock:
            entry = self._by_id.get(session_id)
            return dict(entry) if entry else None

    def _refresh_locked(self) -> None:
        entries: list[dict[str, Any]] = []
        by_id: dict[str, dict[str, Any]] = {}
        if self.root.is_dir():
            candidates = sorted(self.root.rglob("imu_data.csv"))
            for path in candidates:
                try:
                    resolved = path.resolve()
                    if not resolved.is_relative_to(self.root):
                        continue
                    stat = resolved.stat()
                    key = (str(resolved), stat.st_mtime_ns, stat.st_size)
                    summary = self._summary_cache.get(key)
                    if summary is None:
                        summary = self._summarize(resolved)
                        # Bound stale cache growth for long-running sessions.
                        if len(self._summary_cache) > 256:
                            self._summary_cache.clear()
                        self._summary_cache[key] = summary
                    entry = dict(summary)
                    entry["id"] = resolved.relative_to(self.root).as_posix()
                    entry["path"] = str(resolved)
                    entry["size_bytes"] = stat.st_size
                    entry["mtime"] = stat.st_mtime
                    entry["modified_iso"] = time.strftime(
                        "%Y-%m-%dT%H:%M:%S", time.localtime(stat.st_mtime)
                    )
                    entries.append(entry)
                    by_id[entry["id"]] = entry
                except OSError as exc:
                    LOG.warning("cannot inspect session %s: %s", path, exc)
                except Exception:
                    LOG.exception("cannot summarize session %s", path)
        entries.sort(key=lambda item: item.get("mtime", 0.0), reverse=True)
        self._entries = entries
        self._by_id = by_id
        self._cache_at = time.monotonic()

    def _summarize(self, path: Path) -> dict[str, Any]:
        meta: dict[str, Any] = {}
        meta_path = path.with_name("session_meta.json")
        if meta_path.is_file():
            try:
                loaded = json.loads(meta_path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    meta = loaded
            except Exception:
                LOG.debug("cannot read %s", meta_path, exc_info=True)

        meta_rate = meta.get("rate")
        meta_rate_valid = isinstance(meta_rate, (int, float)) and 1.0 <= float(meta_rate) <= 1000.0
        rate: Optional[float] = float(meta_rate) if meta_rate_valid else None

        row_count = 0
        valid = 0
        invalid = 0
        first_t: Optional[float] = None
        last_t: Optional[float] = None
        first_valid_t: Optional[float] = None
        last_valid_t: Optional[float] = None
        last_dev: Optional[int] = None
        dev_deltas: list[float] = []

        with path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            for row in reader:
                row_count += 1
                if not row.get("t_mono_s") or not row.get("ctl_hex"):
                    row = normalize_row(row)
                t = to_float(row.get("t_mono_s"), default=None)
                ctl = (row.get("ctl_hex") or "").strip().lower()
                dev = to_float(row.get("dev_ms"), default=None)
                if t is not None:
                    if first_t is None:
                        first_t = t
                    last_t = t
                if dev is not None:
                    dev_int = int(dev)
                    if last_dev is not None and dev_int > last_dev:
                        dev_deltas.append(dev_int - last_dev)
                    last_dev = dev_int
                if ctl == VALID_CTL:
                    valid += 1
                    if t is not None:
                        if first_valid_t is None:
                            first_valid_t = t
                        last_valid_t = t
                else:
                    invalid += 1

        if first_valid_t is not None and last_valid_t is not None:
            first_t = first_valid_t
            last_t = last_valid_t
        if rate is None:
            rate = 100.0
            if dev_deltas:
                try:
                    inferred = 1000.0 / statistics.median(dev_deltas)
                    if 1.0 <= inferred <= 1000.0:
                        rate = round(inferred, 2)
                except statistics.StatisticsError:
                    pass

        rel_parent = path.parent.name
        parts = []
        try:
            parts = list(path.parent.relative_to(self.root).parts)
        except ValueError:
            parts = [rel_parent]

        return {
            "label": "/".join(parts) if parts else rel_parent,
            "rel_dir": "/".join(parts) if parts else rel_parent,
            "rate_hz": rate,
            "meta_rate_hz": float(meta_rate) if meta_rate_valid else None,
            "duration_s": round(max(0.0, (last_t or 0.0) - (first_t or 0.0)), 3),
            "rows": row_count,
            "valid_frames": valid,
            "invalid_frames": invalid,
            "report_tag": meta.get("report_tag"),
            "duration_requested_s": meta.get("duration"),
        }


# ---------------------------------------------------------------------------
# Replay worker
# ---------------------------------------------------------------------------
class ReplayRun:
    """Read a CSV and emit pipeline frames in (compressed) source time.

    Gaps longer than 2 s are compressed to 0.6 s of playback so long silent
    stretches in the historical recording do not freeze the visualisation.
    Device-time gap detection inside the pipeline still sees the original
    timestamps, so drop counts are unchanged by the compression.
    """

    def __init__(self, entry: dict[str, Any], speed: float = 1.0, start_s: float = 0.0):
        self.entry = entry
        self.speed = max(0.1, min(100.0, float(speed)))
        try:
            start_value = max(0.0, float(start_s))
        except (TypeError, ValueError):
            start_value = 0.0
        duration = float(entry.get("duration_s") or 0.0)
        if duration > 0.0:
            start_value = min(start_value, max(0.0, duration - 0.001))
        self.start_s = start_value
        self.pipeline = MotionPipeline(
            PipelineConfig(
                rate_hz=float(entry.get("rate_hz") or 100.0),
                report_tag=0x0FFF,
            )
        )
        self.queue: "queue.Queue[dict[str, Any]]" = queue.Queue(maxsize=512)
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self.finished = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._status = "starting"
        self._status_text = "正在载入回放…"
        self._error: Optional[str] = None
        self._compressed_gaps = 0
        self._compressed_s = 0.0
        self._queue_dropped = 0
        self._started_at = time.monotonic()

    # -- lifecycle -----------------------------------------------------------
    def start(self) -> None:
        self._thread = threading.Thread(
            target=self._run, name="trajviz-replay", daemon=True
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def join(self, timeout: float = 1.0) -> None:
        if self._thread is not None:
            self._thread.join(timeout=timeout)

    # -- state ---------------------------------------------------------------
    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            pipeline_snapshot = self.pipeline.snapshot()
            status = self._status
            status_text = self._status_text
            error = self._error
            compressed_gaps = self._compressed_gaps
            compressed_s = self._compressed_s
            queue_dropped = self._queue_dropped
        duration = float(self.entry.get("duration_s") or 0.0)
        last_rel = pipeline_snapshot.get("last_t_rel") or 0.0
        progress = 0.0
        if duration > 0:
            progress = max(0.0, min(1.0, float(last_rel) / duration))
        if status in ("ended",):
            progress = 1.0
        return {
            "source": "replay",
            "session_id": self.entry.get("id"),
            "status_code": status,
            "status_text": status_text,
            "error": error,
            "pipeline": pipeline_snapshot,
            "replay": {
                "session": public_session(self.entry),
                "speed": self.speed,
                "start_s": round(self.start_s, 3),
                "progress": round(progress, 4),
                "compressed_gaps": compressed_gaps,
                "compressed_s": round(compressed_s, 2),
                "long_gap_compress_s": LONG_GAP_PLAY_S,
                "queue_dropped": queue_dropped,
                "done": self.finished.is_set(),
            },
            "stream": {"sse_hz": 30.0},
        }

    # -- worker --------------------------------------------------------------
    def _run(self) -> None:
        path = Path(self.entry.get("path", ""))
        wall0 = time.monotonic()
        play_t = 0.0
        last_source_t: Optional[float] = None
        session_t0: Optional[float] = None
        playback_started = False
        session_id = self.entry.get("id")

        try:
            with path.open("r", encoding="utf-8-sig", newline="") as handle:
                reader = csv.DictReader(handle)
                with self._lock:
                    self._status = "playing"
                    self._status_text = "回放中"
                for row in reader:
                    if self._stop.is_set():
                        break
                    if not row.get("t_mono_s") or not row.get("ctl_hex"):
                        row = normalize_row(row)
                    source_t = to_float(row.get("t_mono_s"), default=None)
                    if source_t is None:
                        source_t = last_source_t if last_source_t is not None else 0.0

                    if session_t0 is None:
                        session_t0 = source_t
                    if not playback_started:
                        relative = source_t - session_t0
                        if self.start_s > 0.0 and relative < self.start_s:
                            # Pre-roll the engine so seeking preserves the
                            # cumulative metrics, coverage and heat at the
                            # target position. These frames are not streamed.
                            with self._lock:
                                self.pipeline.observe_row(row)
                            last_source_t = source_t
                            continue
                        playback_started = True
                        wall0 = time.monotonic()
                        play_t = 0.0

                    if last_source_t is None:
                        delta = 0.0
                    else:
                        delta = source_t - last_source_t
                        if delta < 0:
                            delta = 0.0
                    if delta > LONG_GAP_S:
                        play_delta = LONG_GAP_PLAY_S
                        with self._lock:
                            self._compressed_gaps += 1
                            self._compressed_s += delta - LONG_GAP_PLAY_S
                    else:
                        play_delta = delta
                    last_source_t = source_t

                    target = wall0 + play_t / self.speed
                    while True:
                        remaining = target - time.monotonic()
                        if remaining <= 0:
                            break
                        if self._stop.wait(min(remaining, 0.1)):
                            break
                    if self._stop.is_set():
                        break

                    with self._lock:
                        frame = self.pipeline.observe_row(row)
                    if frame is not None:
                        frame["session_id"] = session_id
                        self._put_frame(frame)
                    play_t += play_delta

                    if self._stop.is_set():
                        break

                if not self._stop.is_set():
                    with self._lock:
                        self._status = "ended"
                        self._status_text = "回放完成"
                    self.finished.set()
                else:
                    with self._lock:
                        self._status = "stopped"
                        self._status_text = "回放已停止"
                    self.finished.set()
        except Exception as exc:  # malformed CSV, I/O error, ...
            LOG.exception("replay failed: %s", path)
            with self._lock:
                self._status = "error"
                self._status_text = "回放失败"
                self._error = str(exc)
            self.finished.set()

    def _put_frame(self, frame: dict[str, Any]) -> None:
        try:
            self.queue.put_nowait(frame)
        except queue.Full:
            try:
                self.queue.get_nowait()
                with self._lock:
                    self._queue_dropped += 1
            except queue.Empty:
                pass
            try:
                self.queue.put_nowait(frame)
            except queue.Full:
                pass
