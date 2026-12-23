"""Serverless Figures & Reports endpoint for the static Vercel deployment.

The local app keeps sessions on disk and calls /api/studio/*.  Vercel has no
persistent Python filesystem, so this endpoint is stateless: the browser sends
the selected CSV (and optional theory CSV) with each figure/metrics/report
request.  The heavy lifting is the same trajviz.studio code used locally.
"""

from __future__ import annotations

import json
import sys
import tempfile
import traceback
from email.parser import BytesParser
from email.policy import default as email_policy
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
for candidate in (ROOT / "measurement", Path(__file__).resolve().parent / "measurement"):
    if (candidate / "trajviz").is_dir():
        sys.path.insert(0, str(candidate))
        break

from trajviz.replay import SessionCatalog  # noqa: E402
from trajviz.studio import (  # noqa: E402
    build_range_metrics,
    build_report_zip,
    load_series,
    load_theory_series,
    render_figure,
)

MAX_BODY = 4_500_000


class handler(BaseHTTPRequestHandler):
    server_version = "rpm-gravity-studio/1"

    def log_message(self, fmt, *args):  # keep Vercel logs quiet on success
        return

    def _send(self, status: int, body: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _error(self, status: int, message: str) -> None:
        self._send(status, json.dumps({"error": message}).encode("utf-8"), "application/json")

    def do_GET(self):
        self._error(405, "POST required")

    def do_POST(self):
        temp_paths: list[Path] = []
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0:
                raise ValueError("empty upload")
            if length > MAX_BODY:
                raise ValueError("file is too large for the online service (limit about 4.5 MB); use the local app for larger logs")
            body = self.rfile.read(length)
            content_type = self.headers.get("Content-Type") or ""
            if "multipart/form-data" not in content_type:
                raise ValueError("multipart/form-data required")
            fields = _multipart_fields(content_type, body)
            action = (parse_qs(urlparse(self.path).query).get("action") or ["figure"])[0]
            spec_field = fields.get("spec")
            spec = {}
            if spec_field and spec_field[0]:
                spec = json.loads(spec_field[0].decode("utf-8"))
                if not isinstance(spec, dict):
                    raise ValueError("spec must be an object")
            csv_field = fields.get("csv")
            if not csv_field or not csv_field[0]:
                raise ValueError("CSV file required")
            csv_name = csv_field[1] or "recording.csv"
            csv_path = _write_temp(csv_field[0], temp_paths, suffix=".csv")
            theory_field = fields.get("theory")
            theory_path = None
            if theory_field and theory_field[0]:
                theory_path = _write_temp(theory_field[0], temp_paths, suffix=".csv")

            if action == "info":
                summary = SessionCatalog(Path(tempfile.gettempdir()))._summarize(csv_path)
                payload = {
                    "name": csv_name,
                    "duration_s": summary.get("duration_s", 0.0),
                    "rows": summary.get("rows", 0),
                    "valid_frames": summary.get("valid_frames", 0),
                    "invalid_frames": summary.get("invalid_frames", 0),
                    "rate_hz": summary.get("rate_hz", 100.0),
                    "report_tag": summary.get("report_tag"),
                }
                self._send(200, json.dumps(payload).encode("utf-8"), "application/json")
                return

            if action not in ("figure", "metrics", "report"):
                raise ValueError("unknown action")
            rate_hz = float(spec.get("rate_hz") or 100.0)
            data = load_series(
                csv_path,
                session_id="online",
                label=csv_name,
                rate_hz=rate_hz,
                start_s=spec.get("start_s"),
                end_s=spec.get("end_s"),
                cumulative_origin=str(spec.get("cumulative_origin") or "range"),
            )
            if int(data.get("samples") or 0) <= 0:
                raise ValueError("no valid frames in the selected range")
            if spec.get("show_theory"):
                if theory_path is None:
                    raise ValueError("theory CSV is not loaded for this online session")
                try:
                    data["theory"] = load_theory_series(
                        theory_path,
                        start_s=spec.get("start_s"),
                        end_s=spec.get("end_s"),
                        cumulative_origin=str(spec.get("cumulative_origin") or "range"),
                    )
                except Exception as exc:
                    raise ValueError(f"theory CSV rejected: {exc}") from exc

            if action == "metrics":
                metrics = build_range_metrics(data, spec.get("lever_arm", 0.10))
                if int(metrics.get("samples") or 0) <= 0:
                    raise ValueError("no valid frames in the selected range")
                self._send(200, json.dumps(metrics).encode("utf-8"), "application/json")
                return

            if action == "report":
                payload = build_report_zip(data, spec)
                self._send(200, payload, "application/zip")
                return

            spec.setdefault("format", "png")
            payload, fmt = render_figure(data, spec)
            mime = {"png": "image/png", "svg": "image/svg+xml", "pdf": "application/pdf"}.get(fmt, "application/octet-stream")
            self._send(200, payload, mime)
        except ValueError as exc:
            self._error(400, str(exc))
        except Exception:
            traceback.print_exc()
            self._error(500, "online studio request failed")
        finally:
            for path in temp_paths:
                try:
                    path.unlink(missing_ok=True)
                except OSError:
                    pass


def _write_temp(data: bytes, paths: list[Path], *, suffix: str) -> Path:
    handle = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    try:
        handle.write(data)
    finally:
        handle.close()
    path = Path(handle.name)
    paths.append(path)
    return path


def _multipart_fields(content_type: str, body: bytes) -> dict[str, tuple[bytes, str | None]]:
    prepared = b"Content-Type: " + content_type.encode("latin-1") + b"\r\nMIME-Version: 1.0\r\n\r\n"
    message = BytesParser(policy=email_policy).parsebytes(prepared + body)
    fields: dict[str, tuple[bytes, str | None]] = {}
    for part in message.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if not name:
            continue
        payload = part.get_payload(decode=True) or b""
        fields[str(name)] = (payload, part.get_filename())
    return fields
