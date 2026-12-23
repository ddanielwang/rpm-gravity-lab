"""Low-occupancy BLE live source and subscriber fan-out.

Design points:
* BLE scanning/connecting is done on a dedicated background thread with its own
  asyncio loop.  Notification parsing and trajectory processing never touch the
  HTTP/SSE handler thread other than enqueueing compact frame dictionaries.
* The sensor is only scanned/connected while at least one real-time SSE client
  is subscribed.  After the last client leaves, a short grace timer releases the
  BLE connection (default 1.5 s) so switching to replay does not occupy the IMU.
* A local advisory file lock prevents two RPM Gravity Laboratory server processes from trying
  to own the same sensor at once.  It cannot stop the legacy logger from
  connecting; stop that process before using live mode.
* On disconnect the source rescans and reconnects with capped exponential
  backoff.  Each new BLE session gets a fresh MotionPipeline and session id so
  the browser can reset its relative trajectory cleanly.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
import logging
import os
from pathlib import Path
import queue
import threading
import time
from typing import Any, Optional

from .pipeline import MotionPipeline, PipelineConfig
from .protocol import (
    ADV_SERVICE_UUID,
    BATTERY_CHAR_UUID,
    DEVICE_ID,
    DEVICE_NAME_HINT,
    NOTIFY_UUID,
    SERVICE_UUID,
    WRITE_UUID,
    parse_packet,
)

LOG = logging.getLogger("trajviz.live")

try:  # POSIX / macOS advisory lock
    import fcntl
except ImportError:  # pragma: no cover - target platform is macOS
    fcntl = None  # type: ignore[assignment]


BLE_GRACE_S = 2.0
SCAN_TIMEOUT_S = 5.0
SCAN_RETRY_S = 2.0
CONNECT_TIMEOUT_S = 20.0
RECONNECT_BASE_S = 1.0
RECONNECT_MAX_S = 10.0
SSE_QUEUE_SIZE = 512


@dataclass
class LiveSettings:
    rate_hz: int = 100
    report_tag: int = 0x0FFF
    use_ble: bool = True
    lock_path: Path = field(default_factory=lambda: Path(".runtime/ble_owner.lock"))
    scan_timeout_s: float = SCAN_TIMEOUT_S
    scan_retry_s: float = SCAN_RETRY_S
    connect_timeout_s: float = CONNECT_TIMEOUT_S
    grace_s: float = BLE_GRACE_S
    sse_hz: float = 30.0


class LiveFeed:
    """Thread-safe fan-out from one BLE source to many SSE consumers.

    Each subscriber owns a bounded queue.  If a browser cannot keep up, the
    oldest queued frames are dropped; frames are absolute states, so the next
    frame still carries the correct pose and the dropped count is exposed.
    """

    def __init__(self, settings: LiveSettings):
        self.settings = settings
        self._lock = threading.RLock()
        self._subscribers: dict[int, queue.Queue] = {}
        self._next_token = 1
        self._idle_timer: Optional[threading.Timer] = None
        self._source: Optional[LiveSource] = None
        self._shutdown = False
        self._session_id = 0
        self._pipeline_snapshot: dict[str, Any] = {}
        self._queue_dropped = 0
        enabled = bool(settings.use_ble)
        self._ble: dict[str, Any] = {
            "enabled": enabled,
            "status": "idle" if enabled else "disabled",
            "text": "等待实时连接" if enabled else "BLE 已禁用（--no-ble）",
            "device_name": None,
            "address": None,
            "rssi": None,
            "scan_attempts": 0,
            "connect_attempts": 0,
            "reconnects": 0,
            "last_error": None,
        }
        self._source_created = False

    # -- subscription lifecycle ---------------------------------------------
    def subscribe(self) -> tuple[int, "queue.Queue"]:
        q: queue.Queue = queue.Queue(maxsize=SSE_QUEUE_SIZE)
        with self._lock:
            if self._shutdown:
                raise RuntimeError("live feed is shutting down")
            token = self._next_token
            self._next_token += 1
            self._subscribers[token] = q
            self._cancel_idle_timer_locked()
            if self.settings.use_ble:
                self._ensure_source_locked()
                source = self._source
            else:
                source = None
        if source is not None:
            source.request_live()
        return token, q

    def unsubscribe(self, token: int) -> None:
        with self._lock:
            self._subscribers.pop(token, None)
            if self._subscribers or self._shutdown:
                return
            self._schedule_idle_locked()

    def shutdown(self) -> None:
        with self._lock:
            self._shutdown = True
            self._cancel_idle_timer_locked()
            source = self._source
        if source is not None:
            source.request_idle()
            source.shutdown()
            source.join(timeout=3.0)

    def _ensure_source_locked(self) -> None:
        if self._source is not None and self._source.is_alive():
            return
        if self._source_created:
            # A source thread that has died cannot be restarted safely; mark
            # unavailable and create a fresh one for the next subscription.
            LOG.warning("BLE source thread stopped unexpectedly; starting a new one")
        self._source = LiveSource(self)
        self._source_created = True
        self._source.start()

    def _cancel_idle_timer_locked(self) -> None:
        if self._idle_timer is not None:
            self._idle_timer.cancel()
            self._idle_timer = None

    def _schedule_idle_locked(self) -> None:
        self._cancel_idle_timer_locked()
        grace = max(0.2, self.settings.grace_s)
        timer = threading.Timer(grace, self._on_idle_timer)
        timer.daemon = True
        self._idle_timer = timer
        timer.start()

    def _on_idle_timer(self) -> None:
        with self._lock:
            self._idle_timer = None
            if self._subscribers or self._shutdown:
                return
            source = self._source
        if source is not None:
            source.request_idle()

    # -- source callbacks ----------------------------------------------------
    def publish_frame(self, frame: dict[str, Any]) -> None:
        with self._lock:
            targets = list(self._subscribers.values())
            for q in targets:
                try:
                    q.put_nowait(frame)
                except queue.Full:
                    try:
                        q.get_nowait()
                        self._queue_dropped += 1
                    except queue.Empty:
                        pass
                    try:
                        q.put_nowait(frame)
                    except queue.Full:
                        pass

    def set_ble(self, **fields: Any) -> None:
        with self._lock:
            self._ble.update(fields)

    def begin_session(self, snapshot: dict[str, Any]) -> int:
        """Start a new pipeline epoch; discard stale frames queued for SSE."""
        with self._lock:
            self._session_id += 1
            self._pipeline_snapshot = snapshot
            # Frames from the old BLE session must not leak into the new one.
            for q in self._subscribers.values():
                while True:
                    try:
                        q.get_nowait()
                    except queue.Empty:
                        break
            return self._session_id

    def update_pipeline(self, snapshot: dict[str, Any]) -> None:
        with self._lock:
            self._pipeline_snapshot = snapshot

    def clear_pipeline(self) -> None:
        with self._lock:
            self._pipeline_snapshot = {}

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            ble = dict(self._ble)
            pipeline = self._pipeline_snapshot
            session_id = self._session_id
            queue_dropped = self._queue_dropped
            subscriber_count = len(self._subscribers)
        return {
            "source": "live",
            "session_id": session_id,
            "status_code": ble.get("status", "idle"),
            "status_text": ble.get("text", ""),
            "ble": ble,
            "pipeline": pipeline,
            "stream": {
                "sse_hz": self.settings.sse_hz,
                "queue_dropped": queue_dropped,
                "subscribers": subscriber_count,
            },
        }

    @property
    def source(self) -> Optional["LiveSource"]:
        return self._source


class LiveSource(threading.Thread):
    """Persistent BLE worker thread; idles without touching Bluetooth."""

    def __init__(self, feed: LiveFeed):
        super().__init__(name="trajviz-ble", daemon=True)
        self.feed = feed
        self.settings = feed.settings
        self._want_live = threading.Event()
        self._shutdown = threading.Event()
        self._scan_attempts = 0
        self._connect_attempts = 0
        self._reconnects = 0
        self._has_streamed = False
        self._pipeline: Optional[MotionPipeline] = None
        self._session_id = 0
        self._battery: Optional[int] = None

    # -- controlling thread --------------------------------------------------
    def request_live(self) -> None:
        self._want_live.set()

    def request_idle(self) -> None:
        self._want_live.clear()

    def shutdown(self) -> None:
        self._shutdown.set()
        self._want_live.clear()

    def run(self) -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            loop.run_until_complete(self._main())
        except Exception:  # pragma: no cover - last-resort thread guard
            LOG.exception("BLE source thread crashed")
            self._status("error", "实时采集线程异常", last_error="BLE source thread crashed")
        finally:
            loop.close()
            self.feed.clear_pipeline()

    # -- helpers -------------------------------------------------------------
    @property
    def _active(self) -> bool:
        return self._want_live.is_set() and not self._shutdown.is_set()

    async def _wait_active(self, seconds: float) -> None:
        deadline = time.monotonic() + max(0.0, seconds)
        while self._active and time.monotonic() < deadline:
            await asyncio.sleep(0.05)

    def _status(self, code: str, text: str, **extra: Any) -> None:
        payload = {
            "enabled": True,
            "status": code,
            "text": text,
            "scan_attempts": self._scan_attempts,
            "connect_attempts": self._connect_attempts,
            "reconnects": self._reconnects,
        }
        payload.update(extra)
        self.feed.set_ble(**payload)

    def _try_lock(self) -> Optional[int]:
        """Return an fd, -1/-2 when locking is unavailable, or None when held.

        The lock is advisory and exists only to stop two RPM Gravity Laboratory instances from
        fighting over the sensor.  A read-only checkout (or sandboxed launch)
        must still be able to use live mode, so an unwritable lock file is
        reported and then ignored instead of being mistaken for "busy".
        """
        if fcntl is None:
            return -1
        path = Path(self.settings.lock_path)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            fd = os.open(path, os.O_CREAT | os.O_RDWR, 0o644)
        except OSError as exc:
            LOG.warning("cannot open BLE lock file %s (%s); continuing without advisory lock", path, exc)
            return -2
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            os.close(fd)
            return None
        except OSError as exc:
            LOG.warning("cannot lock %s (%s); continuing without advisory lock", path, exc)
            os.close(fd)
            return -2
        try:
            os.ftruncate(fd, 0)
            os.write(fd, f"pid={os.getpid()}\n".encode("ascii"))
        except OSError:
            pass
        return fd

    @staticmethod
    def _release_lock(fd: Optional[int]) -> None:
        if fd is None or fd < 0:
            return
        try:
            if fcntl is not None:
                fcntl.flock(fd, fcntl.LOCK_UN)
        except OSError:
            pass
        try:
            os.close(fd)
        except OSError:
            pass

    # -- main loop -----------------------------------------------------------
    async def _main(self) -> None:
        try:
            from bleak import BleakClient, BleakScanner  # lazy: replay works without bleak
        except Exception as exc:
            LOG.error("bleak is not importable; live BLE is unavailable: %s", exc)
            while not self._shutdown.is_set():
                if self._want_live.is_set():
                    self._status(
                        "unavailable",
                        "BLE 依赖不可用，请先在 .venv 安装 bleak",
                        last_error=str(exc),
                    )
                await asyncio.sleep(0.2)
            return
        LOG.info("BLE source started (idle until a live client subscribes)")
        backoff = RECONNECT_BASE_S

        while not self._shutdown.is_set():
            if not self._want_live.is_set():
                self._pipeline = None
                self._status("idle", "等待实时连接")
                await asyncio.sleep(0.2)
                continue

            lock_fd = self._try_lock()
            if lock_fd is None:
                self._status(
                    "busy",
                    "BLE 正被另一个 RPM 重力实验平台实例占用",
                    last_error="另一个 RPM 重力实验平台进程持有 .runtime/ble_owner.lock",
                )
                await self._wait_active(2.0)
                continue

            try:
                self._scan_attempts += 1
                if self._has_streamed:
                    self._reconnects += 1
                    self._status(
                        "scanning",
                        "断连后重新扫描 im600-V3.13…",
                        last_error=None,
                    )
                else:
                    self._status("scanning", "扫描 im600-V3.13…", last_error=None)

                target = await self._scan(BleakScanner)
                if not self._active:
                    continue
                if target is None:
                    self._status(
                        "scanning",
                        f"未发现 im600-V3.13，{self.settings.scan_retry_s:.0f}s 后重试",
                    )
                    await self._wait_active(self.settings.scan_retry_s)
                    continue

                device, rssi = target
                self._connect_attempts += 1
                name = device.name or "im600"
                address = device.address
                self._status("connecting", f"连接 {name}…", device_name=name, address=address, rssi=rssi)
                streamed = await self._stream(BleakClient, device, name, address, rssi)
                if not self._active:
                    continue
                if streamed:
                    self._has_streamed = True
                    backoff = RECONNECT_BASE_S
                    self._status(
                        "reconnecting",
                        f"BLE 已断开，{backoff:.0f}s 后重连",
                        device_name=name,
                        address=address,
                        rssi=rssi,
                    )
                    await self._wait_active(backoff)
                    backoff = min(RECONNECT_MAX_S, max(RECONNECT_BASE_S, backoff * 2.0))
                else:
                    self._status(
                        "error",
                        f"连接/通信异常，{backoff:.0f}s 后重试",
                        device_name=name,
                        address=address,
                        rssi=rssi,
                    )
                    await self._wait_active(backoff)
                    backoff = min(RECONNECT_MAX_S, max(RECONNECT_BASE_S, backoff * 2.0))
            except Exception as exc:
                LOG.exception("BLE session failed")
                self._status(
                    "error",
                    "实时采集异常，稍后重试",
                    last_error=str(exc),
                )
                await self._wait_active(backoff)
                backoff = min(RECONNECT_MAX_S, max(RECONNECT_BASE_S, backoff * 2.0))
            finally:
                self._release_lock(lock_fd)

        self._status("idle", "实时采集已停止")
        LOG.info("BLE source stopped")

    async def _scan(self, scanner_cls):
        self._status("scanning", "扫描 im600-V3.13…")
        found: list[tuple[int, Any, Optional[int]]] = []

        def on_detected(device, adv):
            name = device.name or adv.local_name or ""
            address = (device.address or "").upper()
            uuids = [u.lower() for u in (adv.service_uuids or [])]
            if address == DEVICE_ID.upper():
                rank = 0
            elif ADV_SERVICE_UUID in uuids:
                rank = 1
            elif DEVICE_NAME_HINT in name.lower():
                rank = 2
            else:
                return
            # Keep the best-ranked candidate seen in this scan.
            if not found or rank < found[0][0]:
                found[:] = [(rank, device, getattr(adv, "rssi", None))]
            # The exact device UUID (or its advertised service) is sufficiently
            # specific; stop scanning early to get to data faster.
            if rank <= 1:
                found[:] = [(rank, device, getattr(adv, "rssi", None))]

        scanner = scanner_cls(detection_callback=on_detected)
        await scanner.start()
        try:
            deadline = time.monotonic() + self.settings.scan_timeout_s
            while self._active and time.monotonic() < deadline:
                if found and found[0][0] <= 1:
                    break
                await asyncio.sleep(0.1)
            if found:
                _, device, rssi = found[0]
                LOG.info(
                    "found %s (%s) rssi=%s",
                    device.name,
                    device.address,
                    rssi,
                )
                return device, rssi
            return None
        finally:
            try:
                await scanner.stop()
            except Exception:
                LOG.debug("scanner.stop failed", exc_info=True)

    async def _stream(self, client_cls, device, name: str, address: str, rssi: Optional[int]) -> bool:
        disconnected = asyncio.Event()
        pipeline = MotionPipeline(
            PipelineConfig(rate_hz=float(self.settings.rate_hz), report_tag=self.settings.report_tag)
        )
        self._pipeline = pipeline
        self._session_id = self.feed.begin_session(pipeline.snapshot())
        self.feed.update_pipeline(pipeline.snapshot())
        self._battery = None
        frame_idx = 0
        t0 = time.monotonic()
        streamed = False

        def on_disconnect(_client):
            LOG.info("BLE disconnected")
            disconnected.set()

        def on_notify(_sender, data: bytearray):
            nonlocal frame_idx
            frame_idx += 1
            try:
                row = parse_packet(data, frame_idx, time.monotonic() - t0, self._battery)
                frame = pipeline.observe_row(row)
                if frame is not None:
                    frame["session_id"] = self._session_id
                    self.feed.publish_frame(frame)
            except Exception:
                # Never let a malformed notification kill the BLE callback loop.
                LOG.exception("notification processing failed")

        client = client_cls(
            device,
            timeout=self.settings.connect_timeout_s,
            disconnected_callback=on_disconnect,
        )
        try:
            await client.connect()
            notify_char, write_char, battery_char = self._resolve_chars(client)
            if battery_char is not None:
                try:
                    value = await client.read_gatt_char(battery_char)
                    if value:
                        self._battery = int(value[0])
                except Exception:
                    LOG.debug("battery read failed", exc_info=True)
            self._status(
                "connected",
                "已连接，配置上报…",
                device_name=name,
                address=address,
                rssi=rssi,
                last_error=None,
            )
            await client.start_notify(notify_char, on_notify)

            # Same bring-up sequence as imu_rpm_logger.py / imu_mac_plot.py.
            for command in (bytes([0x29]), bytes([0x46])):
                await client.write_gatt_char(write_char, command, response=False)
                await asyncio.sleep(0.2)

            params = bytearray(11)
            params[0] = 0x12
            params[1] = 5
            params[2] = 255
            params[3] = 0
            params[4] = (2 << 1) | 0
            params[5] = max(0, min(250, int(self.settings.rate_hz)))
            params[6] = 1
            params[7] = 3
            params[8] = 5
            params[9] = self.settings.report_tag & 0xFF
            params[10] = (self.settings.report_tag >> 8) & 0xFF
            await client.write_gatt_char(write_char, params, response=False)
            await asyncio.sleep(0.2)
            await client.write_gatt_char(write_char, bytes([0x19]), response=False)
            streamed = True
            self._status(
                "streaming",
                "实时采集中",
                device_name=name,
                address=address,
                rssi=rssi,
                last_error=None,
            )
            LOG.info("live streaming from %s (%s) at %s Hz", name, address, self.settings.rate_hz)

            next_state = time.monotonic()
            while self._active and not disconnected.is_set():
                if time.monotonic() >= next_state:
                    self.feed.update_pipeline(pipeline.snapshot())
                    next_state = time.monotonic() + 0.25
                await asyncio.sleep(0.1)
            if not disconnected.is_set():
                LOG.info("live stream stopped on request")
        except Exception as exc:
            self._status(
                "error",
                "连接或通信异常",
                device_name=name,
                address=address,
                rssi=rssi,
                last_error=str(exc),
            )
            LOG.warning("BLE connection error: %s", exc)
        finally:
            self.feed.update_pipeline(pipeline.snapshot())
            try:
                if client.is_connected:
                    await client.disconnect()
            except Exception:
                LOG.debug("disconnect failed", exc_info=True)
        return streamed

    @staticmethod
    def _resolve_chars(client):
        n_char = w_char = bat_char = None
        for service in client.services:
            service_uuid = service.uuid.lower()
            for char in service.characteristics:
                char_uuid = char.uuid.lower()
                if service_uuid == SERVICE_UUID and char_uuid == NOTIFY_UUID:
                    n_char = char
                elif service_uuid == SERVICE_UUID and char_uuid == WRITE_UUID:
                    w_char = char
                elif char_uuid == BATTERY_CHAR_UUID:
                    bat_char = char
        if n_char is None or w_char is None:
            raise RuntimeError("未找到 0000ae30 下的 ae01/ae02 特征")
        return n_char, w_char, bat_char
