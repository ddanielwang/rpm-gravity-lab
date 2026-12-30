"""Local HTTP/SSE server for RPM Gravity Laboratory (measurement module)."""

from __future__ import annotations

import argparse
from datetime import timezone
from email.utils import formatdate, parsedate_to_datetime
import errno
import json
import logging
import mimetypes
import os
from pathlib import Path
import re
import queue
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Optional
from urllib.parse import parse_qs, unquote, urlparse
import webbrowser

from .live import LiveFeed, LiveSettings
from .protocol import DEVICE_ID
from .replay import ReplayRun, SessionCatalog, public_session
from .reports import analyze_session
from .studio import build_range_metrics, build_report_zip, load_series, load_theory_series, render_figure

LOG = logging.getLogger("trajviz.server")

APP_ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = APP_ROOT / "web"
VERSION = "0.1.0"
SSE_STATE_PERIOD_S = 0.25
SSE_MAX_FRAMES_PER_TICK = 80
SSE_HEARTBEAT_PERIOD_S = 10.0


class AppContext:
    def __init__(
        self,
        *,
        rpm_dir: Path,
        use_ble: bool,
        rate_hz: int,
        report_tag: int,
        sse_hz: float,
    ):
        self.rpm_dir = rpm_dir
        self.use_ble = use_ble
        self.rate_hz = rate_hz
        self.report_tag = report_tag
        self.sse_hz = sse_hz
        self.stop_event = threading.Event()
        self.sessions = SessionCatalog(rpm_dir)
        self._report_lock = threading.Lock()
        self._report_cache: dict[tuple[Any, ...], list[dict[str, Any]]] = {}
        self._progress_lock = threading.Lock()
        self._progress: dict[str, dict[str, Any]] = {}
        self.live = LiveFeed(
            LiveSettings(
                rate_hz=rate_hz,
                report_tag=report_tag,
                use_ble=use_ble,
                lock_path=APP_ROOT / ".runtime" / "ble_owner.lock",
                sse_hz=sse_hz,
            )
        )

    def set_progress(self, job_id: Optional[str], message: str, fraction: Optional[float] = None) -> None:
        if not job_id:
            return
        with self._progress_lock:
            self._progress[job_id] = {
                "message": str(message),
                "fraction": None if fraction is None else max(0.0, min(1.0, float(fraction))),
                "updated_at": time.time(),
                "done": message == "done",
            }
            if len(self._progress) > 256:
                cutoff = time.time() - 900
                self._progress = {key: value for key, value in self._progress.items() if value.get("updated_at", 0) > cutoff}
                if len(self._progress) > 256:
                    for key in list(self._progress)[: len(self._progress) - 256]:
                        self._progress.pop(key, None)

    def get_progress(self, job_id: str) -> Optional[dict[str, Any]]:
        with self._progress_lock:
            value = self._progress.get(job_id)
            return dict(value) if value else None

    def report_rows(self, segment_s: float = 30.0) -> dict[str, Any]:
        """Build/cache RPM run+segment rows using the shared RpmEngine."""
        segment_s = max(1.0, min(600.0, float(segment_s)))
        entries = self.sessions.list()
        rows: list[dict[str, Any]] = []
        errors: list[dict[str, str]] = []
        with self._report_lock:
            for entry in entries:
                key = (
                    entry.get("id"),
                    entry.get("mtime"),
                    entry.get("size_bytes"),
                    segment_s,
                )
                cached = self._report_cache.get(key)
                if cached is None:
                    try:
                        analysis = analyze_session(
                            Path(entry["path"]),
                            entry,
                            segment_s=segment_s,
                        )
                    except Exception as exc:
                        errors.append({"session_id": str(entry.get("id", "")), "error": str(exc)})
                        LOG.exception("report analysis failed for %s", entry.get("id"))
                        continue
                    cached = analysis["rows"]
                    if len(self._report_cache) > 256:
                        self._report_cache.clear()
                    self._report_cache[key] = cached
                rows.extend(dict(row) for row in cached)
        return {
            "generated_at": time.time(),
            "segment_s": segment_s,
            "rows": rows,
            "errors": errors,
        }

    def shutdown(self) -> None:
        self.stop_event.set()
        self.live.shutdown()


class TrajVizServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 64

    def __init__(self, address, handler, context: AppContext):
        self.context = context
        super().__init__(address, handler)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server: TrajVizServer

    # -- generic helpers -----------------------------------------------------
    def log_message(self, fmt, *args):  # noqa: A003 - stdlib API
        LOG.debug("%s - %s", self.address_string(), fmt % args)

    @property
    def context(self) -> AppContext:
        return self.server.context

    def _json(self, payload: Any, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _error_json(self, status: int, message: str) -> None:
        self._json({"error": message}, status=status)

    def _blob(self, data: bytes, content_type: str, filename: Optional[str] = None) -> None:
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.end_headers()
        self.wfile.write(data)

    def _read_json(self, limit: int = 4 * 1024 * 1024) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length") or 0)
        if length < 0 or length > limit:
            raise ValueError("request body too large")
        raw = self.rfile.read(length) if length else b"{}"
        payload = json.loads(raw.decode("utf-8") or "{}")
        if not isinstance(payload, dict):
            raise ValueError("JSON object expected")
        return payload

    def _serve_static(self, path: str) -> None:
        rel = "index.html" if path == "/" else path.lstrip("/")
        target = (WEB_DIR / rel).resolve()
        try:
            target.relative_to(WEB_DIR.resolve())
        except ValueError:
            self._error_json(404, "not found")
            return
        if target.is_dir():
            target = (target / "index.html").resolve()
        try:
            target.relative_to(WEB_DIR.resolve())
        except ValueError:
            self._error_json(404, "not found")
            return
        if not target.is_file():
            self._error_json(404, "not found")
            return
        stat = target.stat()
        etag = f'"{stat.st_mtime_ns:x}-{stat.st_size:x}"'
        last_modified = formatdate(stat.st_mtime, usegmt=True)
        if rel.startswith("vendor/") or rel.startswith("design/assets/"):
            cache_control = "public, max-age=31536000, immutable"
        else:
            cache_control = "no-cache"

        if_none_match = self.headers.get("If-None-Match")
        if if_none_match is not None:
            candidates = {item.strip() for item in if_none_match.split(",")}
            if "*" in candidates or etag in candidates:
                self.send_response(304)
                self.send_header("Cache-Control", cache_control)
                self.send_header("ETag", etag)
                self.send_header("Last-Modified", last_modified)
                self.end_headers()
                return
        if_modified_since = self.headers.get("If-Modified-Since")
        if if_modified_since:
            try:
                since = parsedate_to_datetime(if_modified_since)
                if since.tzinfo is None:
                    since = since.replace(tzinfo=timezone.utc)
                if int(stat.st_mtime) <= int(since.timestamp()):
                    self.send_response(304)
                    self.send_header("Cache-Control", cache_control)
                    self.send_header("ETag", etag)
                    self.send_header("Last-Modified", last_modified)
                    self.end_headers()
                    return
            except (TypeError, ValueError, OverflowError):
                pass

        body = target.read_bytes()
        mime = MIME_TYPES.get(target.suffix.lower()) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", f"{mime}; charset=utf-8" if mime.startswith("text/") or mime in ("application/javascript", "image/svg+xml") else mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache_control)
        self.send_header("ETag", etag)
        self.send_header("Last-Modified", last_modified)
        self.end_headers()
        self.wfile.write(body)

    # -- HTTP routing --------------------------------------------------------
    def do_GET(self):  # noqa: N802 - stdlib API
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        query = parse_qs(parsed.query)

        try:
            if path == "/api/health":
                self._json(
                    {
                        "ok": True,
                        "version": VERSION,
                        "ble_enabled": self.context.use_ble,
                        "sse_hz": self.context.sse_hz,
                        "rate_hz": self.context.rate_hz,
                        "device": {"id": DEVICE_ID, "name": "im600-V3.13"},
                    }
                )
                return
            if path == "/api/sessions":
                self._json(self.context.sessions.payload())
                return
            if path == "/api/live/stream":
                self._serve_live_sse()
                return
            if path == "/api/replay/stream":
                self._serve_replay_sse(query)
                return
            if path == "/api/studio/progress":
                job_id = (query.get("job_id") or [""])[0]
                value = self.context.get_progress(job_id)
                self._json(value or {"message": "", "fraction": None, "done": False})
                return
            if path == "/api/studio/theory":
                session_id = (query.get("session_id") or [""])[0]
                entry = self.context.sessions.get(session_id)
                if not entry:
                    self._error_json(404, "session not found")
                    return
                theory = Path(entry["path"]).parent / "theory.csv"
                self._json({"available": theory.is_file(), "size": theory.stat().st_size if theory.is_file() else 0})
                return
            if path == "/api/reports":
                try:
                    segment_s = float((query.get("segment_s") or ["30"])[0])
                except ValueError:
                    self._error_json(400, "segment_s must be a number")
                    return
                if not (1.0 <= segment_s <= 600.0):
                    self._error_json(400, "segment_s must be between 1 and 600")
                    return
                self._json(self.context.report_rows(segment_s))
                return
            if path == "/favicon.ico":
                self.send_response(302)
                self.send_header("Location", "/favicon-r2.svg")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            if path.startswith("/api/"):
                self._error_json(404, "unknown API endpoint")
                return
            if path != "/" and not path.endswith("/"):
                candidate = (WEB_DIR / path.lstrip("/")).resolve()
                try:
                    candidate.relative_to(WEB_DIR.resolve())
                    is_dir = candidate.is_dir()
                except ValueError:
                    is_dir = False
                if is_dir:
                    self.send_response(302)
                    self.send_header("Location", path + "/")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
            self._serve_static(path)
        except (BrokenPipeError, ConnectionResetError):
            # The EventSource/tab was closed.  Cleanup happens in the SSE
            # handler's finally block; the socket is already gone.
            return
        except Exception:
            LOG.exception("request failed: %s", self.path)
            try:
                self._error_json(500, "internal server error")
            except OSError:
                pass

    def do_POST(self):  # noqa: N802 - stdlib API
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        query = parse_qs(parsed.query)
        try:
            if path == "/api/import":
                self._import_csv(query)
                return
            if path == "/api/studio/figure":
                self._studio_figure()
                return
            if path == "/api/studio/report":
                self._studio_report()
                return
            if path == "/api/studio/metrics":
                self._studio_metrics()
                return
            if path == "/api/studio/progress":
                job_id = (query.get("job_id") or [""])[0]
                value = self.context.get_progress(job_id)
                self._json(value or {"message": "", "fraction": None, "done": False})
                return
            if path == "/api/studio/theory":
                self._studio_theory(query)
                return
            self._error_json(404, "unknown API endpoint")
        except ValueError as exc:
            try:
                self._error_json(400, str(exc))
            except OSError:
                pass
        except Exception:
            LOG.exception("POST failed: %s", self.path)
            try:
                self._error_json(500, "internal server error")
            except OSError:
                pass

    def _import_csv(self, query: dict[str, list[str]]) -> None:
        filename = (query.get("filename") or ["recording.csv"])[0]
        safe = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(filename).name)[:120] or "recording.csv"
        if not safe.lower().endswith(".csv"):
            safe += ".csv"
        stem = safe[:-4] or "recording"
        stamp = time.strftime("%Y%m%d_%H%M%S")
        root = self.context.sessions.root
        folder = root / "imports" / f"{stamp}_{stem}"
        counter = 1
        while folder.exists():
            counter += 1
            folder = root / "imports" / f"{stamp}_{stem}_{counter}"
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / "imu_data.csv"
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            raise ValueError("empty file")
        remaining = length
        with target.open("wb") as handle:
            while remaining > 0:
                chunk = self.rfile.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                handle.write(chunk)
                remaining -= len(chunk)
        if remaining:
            target.unlink(missing_ok=True)
            raise ValueError("incomplete upload")
        # Reject obvious non-CSV uploads early; the session catalog performs
        # the authoritative scan.
        with target.open("r", encoding="utf-8-sig", errors="replace", newline="") as handle:
            first = handle.readline(4096)
        if "," not in first:
            target.unlink(missing_ok=True)
            raise ValueError("not a CSV file")
        self.context.sessions.list(force=True)
        rel = f"imports/{folder.name}/imu_data.csv"
        self._json({"session_id": rel, "label": f"imports/{folder.name}", "bytes": length})
        LOG.info("imported CSV %s (%d bytes)", target, length)

    def _studio_theory(self, query: dict[str, list[str]]) -> None:
        session_id = (query.get("session_id") or [""])[0]
        entry = self.context.sessions.get(session_id)
        if not entry:
            self._error_json(404, "session not found")
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            raise ValueError("empty theory file")
        target = Path(entry["path"]).parent / "theory.csv"
        temporary = target.with_suffix(".csv.part")
        remaining = length
        with temporary.open("wb") as handle:
            while remaining > 0:
                chunk = self.rfile.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                handle.write(chunk)
                remaining -= len(chunk)
        if remaining:
            temporary.unlink(missing_ok=True)
            raise ValueError("incomplete theory upload")
        temporary.replace(target)
        try:
            data = load_theory_series(target)
        except Exception as exc:
            target.unlink(missing_ok=True)
            raise ValueError(f"theory CSV rejected: {exc}") from exc
        self._json({"available": True, "rows": data["rows"], "samples": data["samples"]})

    def _load_theory(self, entry: dict[str, Any], payload: dict[str, Any]) -> Optional[dict[str, Any]]:
        if not payload.get("show_theory"):
            return None
        target = Path(entry["path"]).parent / "theory.csv"
        if not target.is_file():
            raise ValueError("theory CSV is not loaded for this session")
        return load_theory_series(
            target,
            start_s=payload.get("start_s"),
            end_s=payload.get("end_s"),
            cumulative_origin=str(payload.get("cumulative_origin") or "range"),
        )

    def _studio_metrics(self) -> None:
        payload = self._read_json()
        session_id = str(payload.get("session_id") or "")
        entry = self.context.sessions.get(session_id)
        if not entry:
            self._error_json(404, "session not found")
            return
        path = Path(entry["path"])
        job_id = payload.get("job_id")
        self.context.set_progress(job_id, "Loading selected CSV", 0.02)
        data = load_series(
            path,
            session_id=session_id,
            label=str(entry.get("label") or session_id),
            rate_hz=float(entry.get("rate_hz") or 100.0),
            start_s=payload.get("start_s"),
            end_s=payload.get("end_s"),
            cumulative_origin=str(payload.get("cumulative_origin") or "range"),
            progress=lambda stage: self.context.set_progress(job_id, "Computing taSMG and sensor channels" if stage == "computing" else "Reading selected CSV"),
        )
        metrics = build_range_metrics(data, payload.get("lever_arm", 0.10))
        if int(metrics.get("samples") or 0) <= 0:
            raise ValueError("no valid frames in the selected range")
        self.context.set_progress(job_id, "done", 1.0)
        self._json(metrics)

    def _studio_figure(self) -> None:
        payload = self._read_json()
        session_id = str(payload.get("session_id") or "")
        entry = self.context.sessions.get(session_id)
        if not entry:
            self._error_json(404, "session not found")
            return
        path = Path(entry["path"])
        payload = dict(payload)
        payload.pop("session_id", None)
        payload.setdefault("format", "png")
        job_id = payload.get("job_id")
        self.context.set_progress(job_id, "Loading selected CSV", 0.02)
        data = load_series(
            path,
            session_id=session_id,
            label=str(entry.get("label") or session_id),
            rate_hz=float(entry.get("rate_hz") or 100.0),
            start_s=payload.get("start_s"),
            end_s=payload.get("end_s"),
            cumulative_origin=str(payload.get("cumulative_origin") or "range"),
            progress=lambda stage: self.context.set_progress(job_id, "Computing taSMG and sensor channels" if stage == "computing" else "Reading selected CSV"),
        )
        theory = self._load_theory(entry, payload)
        if theory is not None:
            data["theory"] = theory
        self.context.set_progress(job_id, "Rendering figure")
        body, fmt = render_figure(data, payload)
        self.context.set_progress(job_id, "done", 1.0)
        mime = {"png": "image/png", "svg": "image/svg+xml", "pdf": "application/pdf"}.get(fmt, "application/octet-stream")
        self._blob(body, mime)

    def _studio_report(self) -> None:
        payload = self._read_json()
        session_id = str(payload.get("session_id") or "")
        entry = self.context.sessions.get(session_id)
        if not entry:
            self._error_json(404, "session not found")
            return
        path = Path(entry["path"])
        job_id = payload.get("job_id")
        self.context.set_progress(job_id, "Loading selected CSV", 0.02)
        data = load_series(
            path,
            session_id=session_id,
            label=str(entry.get("label") or session_id),
            rate_hz=float(entry.get("rate_hz") or 100.0),
            start_s=payload.get("start_s"),
            end_s=payload.get("end_s"),
            cumulative_origin=str(payload.get("cumulative_origin") or "range"),
            progress=lambda stage: self.context.set_progress(job_id, "Computing taSMG and sensor channels" if stage == "computing" else "Reading selected CSV"),
        )
        theory = self._load_theory(entry, payload)
        if theory is not None:
            data["theory"] = theory
        body = build_report_zip(data, payload, progress=lambda message, fraction=None: self.context.set_progress(job_id, message, fraction))
        self.context.set_progress(job_id, "done", 1.0)
        self._blob(body, "application/zip", f"rpm-report-{time.strftime('%Y%m%d-%H%M%S')}.zip")

    # -- SSE primitives ------------------------------------------------------
    def _sse_start(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-transform")
        self.send_header("Connection", "keep-alive")
        self.send_header("Transfer-Encoding", "chunked")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        self._sse_write(b"retry: 1500\n\n")

    def _sse_write(self, payload: bytes) -> None:
        # HTTP/1.1 chunked framing keeps EventSource alive without relying on a
        # close-delimited HTTP/1.0 body.
        self.wfile.write(f"{len(payload):X}\r\n".encode("ascii"))
        self.wfile.write(payload)
        self.wfile.write(b"\r\n")
        self.wfile.flush()

    def _sse_event(self, event: str, data: Any) -> None:
        payload = f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, separators=(',', ':'))}\n\n"
        self._sse_write(payload.encode("utf-8"))

    def _sse_comment(self, text: str) -> None:
        self._sse_write(f": {text}\n\n".encode("utf-8"))

    def _sse_end(self) -> None:
        try:
            self.wfile.write(b"0\r\n\r\n")
            self.wfile.flush()
        except OSError:
            pass
        self.close_connection = True

    @staticmethod
    def _drain(q: "queue.Queue[dict[str, Any]]", limit: int) -> list[dict[str, Any]]:
        frames: list[dict[str, Any]] = []
        while len(frames) < limit:
            try:
                frames.append(q.get_nowait())
            except queue.Empty:
                break
        return frames

    # -- live SSE ------------------------------------------------------------
    def _serve_live_sse(self) -> None:
        feed = self.context.live
        try:
            token, q = feed.subscribe()
        except RuntimeError as exc:
            self._error_json(503, str(exc))
            return

        started = False
        try:
            self._sse_start()
            started = True
            self._sse_event(
                "hello",
                {
                    "protocol": 1,
                    "source": "live",
                    "ble_enabled": feed.settings.use_ble,
                    "device": {"id": DEVICE_ID, "name": "im600-V3.13"},
                    "rate_hz": feed.settings.rate_hz,
                    "sse_hz": self.context.sse_hz,
                    "version": VERSION,
                },
            )
            self._sse_event("state", self._live_state())
            self._live_sse_loop(q)
        except (BrokenPipeError, ConnectionResetError, OSError):
            LOG.debug("live SSE client disconnected")
        finally:
            feed.unsubscribe(token)
            if started:
                self._sse_end()

    def _live_state(self) -> dict[str, Any]:
        snapshot = self.context.live.snapshot()
        snapshot["protocol"] = 1
        snapshot["server_time"] = time.time()
        return snapshot

    def _live_sse_loop(self, q: "queue.Queue[dict[str, Any]]") -> None:
        tick_s = 1.0 / max(1.0, self.context.sse_hz)
        next_tick = time.monotonic()
        next_state = time.monotonic() + SSE_STATE_PERIOD_S
        last_heartbeat = time.monotonic()
        while not self.context.stop_event.is_set():
            now = time.monotonic()
            if now < next_tick:
                time.sleep(min(next_tick - now, 0.2))
                continue
            next_tick = now + tick_s

            frames = self._drain(q, SSE_MAX_FRAMES_PER_TICK)
            if frames:
                self._sse_event("frames", {"frames": frames})
                last_heartbeat = time.monotonic()

            now = time.monotonic()
            if now >= next_state:
                self._sse_event("state", self._live_state())
                next_state = now + SSE_STATE_PERIOD_S
                last_heartbeat = now

            if (time.monotonic() - last_heartbeat) >= SSE_HEARTBEAT_PERIOD_S:
                self._sse_comment("keepalive")
                last_heartbeat = time.monotonic()

    # -- replay SSE ----------------------------------------------------------
    def _serve_replay_sse(self, query: dict[str, list[str]]) -> None:
        session_id = (query.get("session") or [""])[0]
        try:
            speed = float((query.get("speed") or ["1"])[0])
        except ValueError:
            self._error_json(400, "speed must be a number")
            return
        if not (0.1 <= speed <= 100.0):
            self._error_json(400, "speed must be between 0.1 and 100")
            return
        try:
            start_s = max(0.0, float((query.get("start_s") or ["0"])[0]))
        except ValueError:
            self._error_json(400, "start_s must be a number")
            return
        entry = self.context.sessions.get(session_id)
        if entry is None:
            self._error_json(404, "unknown or missing replay session")
            return

        run = ReplayRun(entry, speed=speed, start_s=start_s)
        # Keep the advertised push rate aligned with the server option.
        run.start()

        started = False
        try:
            self._sse_start()
            started = True
            self._sse_event(
                "hello",
                {
                    "protocol": 1,
                    "source": "replay",
                    "session": public_session(entry),
                    "speed": run.speed,
                    "rate_hz": entry.get("rate_hz"),
                    "sse_hz": self.context.sse_hz,
                    "long_gap_compress_s": 0.6,
                    "version": VERSION,
                },
            )
            self._sse_event("state", self._replay_state(run))
            self._replay_sse_loop(run)
        except (BrokenPipeError, ConnectionResetError, OSError):
            LOG.debug("replay SSE client disconnected")
        finally:
            run.stop()
            run.join(timeout=1.0)
            if started:
                self._sse_end()

    def _replay_state(self, run: ReplayRun) -> dict[str, Any]:
        snapshot = run.snapshot()
        snapshot["protocol"] = 1
        snapshot["server_time"] = time.time()
        snapshot.setdefault("stream", {})["sse_hz"] = self.context.sse_hz
        return snapshot

    def _replay_sse_loop(self, run: ReplayRun) -> None:
        tick_s = 1.0 / max(1.0, self.context.sse_hz)
        next_tick = time.monotonic()
        next_state = time.monotonic() + SSE_STATE_PERIOD_S
        last_heartbeat = time.monotonic()
        while not self.context.stop_event.is_set():
            now = time.monotonic()
            if now < next_tick:
                time.sleep(min(next_tick - now, 0.2))
                continue
            next_tick = now + tick_s

            finished = run.finished.is_set()
            # At end-of-file drain the tail completely before sending done.
            frames = self._drain(run.queue, 100000 if finished else SSE_MAX_FRAMES_PER_TICK)
            if frames:
                self._sse_event("frames", {"frames": frames})
                last_heartbeat = time.monotonic()

            now = time.monotonic()
            if now >= next_state:
                self._sse_event("state", self._replay_state(run))
                next_state = now + SSE_STATE_PERIOD_S
                last_heartbeat = now

            if finished and run.queue.empty():
                state = self._replay_state(run)
                self._sse_event("state", state)
                self._sse_event(
                    "done",
                    {
                        "source": "replay",
                        "session_id": run.entry.get("id"),
                        "status_code": state.get("status_code"),
                        "error": state.get("error"),
                    },
                )
                return

            if (time.monotonic() - last_heartbeat) >= SSE_HEARTBEAT_PERIOD_S:
                self._sse_comment("keepalive")
                last_heartbeat = time.monotonic()


MIME_TYPES = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".map": "application/json",
    ".pdf": "application/pdf",
}


def _positive_rate(value: str) -> int:
    try:
        result = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("must be an integer") from exc
    if not (1 <= result <= 250):
        raise argparse.ArgumentTypeError("must be between 1 and 250 Hz")
    return result


def _sse_rate(value: str) -> float:
    try:
        result = float(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("must be a number") from exc
    if not (5.0 <= result <= 60.0):
        raise argparse.ArgumentTypeError("must be between 5 and 60 Hz")
    return result


def _port(value: str) -> int:
    try:
        result = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("must be an integer") from exc
    if not (1 <= result <= 65535):
        raise argparse.ArgumentTypeError("must be between 1 and 65535")
    return result


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m trajviz",
        description="IM600 本地实时空间轨迹 / RPM 矢量球观测台",
    )
    parser.add_argument("--host", default="127.0.0.1", help="监听地址（默认仅本机 127.0.0.1）")
    parser.add_argument("--port", type=_port, default=8765, help="监听端口（默认 8765）")
    parser.add_argument("--rate", type=_positive_rate, default=100, help="传感器上报/期望速率 Hz（默认 100）")
    parser.add_argument("--report-tag", type=lambda x: int(x, 0), default=0x0FFF, help="订阅掩码，默认 0x0FFF（73B 完整帧）")
    parser.add_argument("--rpm-dir", default=str(APP_ROOT / "rpm_logs"), help="历史 CSV 根目录")
    parser.add_argument("--sse-hz", type=_sse_rate, default=30.0, help="SSE 推送/合并频率（5-60，默认 30）")
    parser.add_argument("--no-ble", action="store_true", help="完全禁用 BLE；只做历史回放/离线演示")
    parser.add_argument("--open", action="store_true", help="启动后自动用浏览器打开页面")
    parser.add_argument("--verbose", action="store_true", help="输出调试日志")
    return parser.parse_args(argv)


def build_context(args: argparse.Namespace) -> AppContext:
    rpm_dir = Path(args.rpm_dir)
    if not rpm_dir.is_absolute():
        rpm_dir = (Path.cwd() / rpm_dir).resolve()
    return AppContext(
        rpm_dir=rpm_dir,
        use_ble=not args.no_ble,
        rate_hz=args.rate,
        report_tag=args.report_tag,
        sse_hz=args.sse_hz,
    )


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
        datefmt="%H:%M:%S",
    )
    # http.server logs every request at INFO through log_message; keep the
    # terminal focused on BLE/trajectory state instead.
    logging.getLogger("trajviz.server").setLevel(logging.DEBUG if args.verbose else logging.INFO)

    context = build_context(args)
    sessions = context.sessions.list(force=True)
    try:
        server = TrajVizServer((args.host, args.port), Handler, context)
    except OSError as exc:
        if exc.errno == errno.EADDRINUSE:
            print(
                f"端口 {args.port} 已被占用。请先关闭已有 RPM Gravity Laboratory，或换端口："
                f"python -m trajviz --port {args.port + 1}",
                file=sys.stderr,
            )
        else:
            print(f"无法启动服务：{exc}", file=sys.stderr)
        return 1

    display_host = "127.0.0.1" if args.host in ("0.0.0.0", "::") else args.host
    url = f"http://{display_host}:{args.port}/"
    print()
    print("  RPM Gravity Laboratory / RPM 重力实验平台")
    print(f"  页面        {url}")
    print(f"  BLE         {'启用（仅实时 SSE 有订阅时占用传感器）' if not args.no_ble else '禁用（--no-ble）'}")
    print(f"  回放会话    {len(sessions)} 个，默认最新：{sessions[0]['label'] if sessions else '无'}")
    print("  停止        Ctrl+C")
    print()
    sys.stdout.flush()

    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever(poll_interval=0.3)
    except KeyboardInterrupt:
        print("\n正在停止…")
    finally:
        context.shutdown()
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
