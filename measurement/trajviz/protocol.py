"""Shared IM600 BLE protocol definitions.

The web application and the original ``imu_rpm_logger.py`` both use this module
for packet parsing so the live stream, the CSV replay and the command-line
logger agree on field names and scale factors.
"""

from __future__ import annotations

import datetime

DEVICE_ID = "935847FC-9ADE-E35D-4409-8D314AD77DFE"
DEVICE_NAME_HINT = "im600"
ADV_SERVICE_UUID = "0000494d-0000-1000-8000-00805f9b34fb"
SERVICE_UUID = "0000ae30-0000-1000-8000-00805f9b34fb"
NOTIFY_UUID = "0000ae02-0000-1000-8000-00805f9b34fb"
WRITE_UUID = "0000ae01-0000-1000-8000-00805f9b34fb"
BATTERY_CHAR_UUID = "00002a19-0000-1000-8000-00805f9b34fb"

SCALE_ACCEL = 0.00478515625
SCALE_QUAT = 0.000030517578125
SCALE_ANGLE = 0.0054931640625
SCALE_GYRO = 0.06103515625
SCALE_MAG = 0.15106201171875
SCALE_TEMP = 0.01
SCALE_PRESSURE = 0.0002384185791
SCALE_HEIGHT = 0.0010728836

# The subscription mask used by the app.  A full report is 73 bytes and carries
# acceleration, gyroscope, quaternion, Euler angles, step state, etc.
VALID_CTL = "0x0fff"
EXPECTED_CTL = 0x0FFF
EXPECTED_VALID_LEN = 73

CSV_FIELDS = [
    "frame_idx", "host_iso", "t_mono_s", "dev_ms", "ctl_hex", "pkt_len", "tail_len",
    "aX", "aY", "aZ",
    "AX", "AY", "AZ",
    "gX", "gY", "gZ",
    "mX", "mY", "mZ",
    "temp_c", "pressure", "height",
    "q_w", "q_x", "q_y", "q_z",
    "angleX", "angleY", "angleZ",
    "offsetX", "offsetY", "offsetZ",
    "steps", "walking", "running", "biking", "driving",
    "asX", "asY", "asZ",
    "adc_mv", "gpio_m", "gpio_n",
    "battery_pct",
]


def i16_le(buf, off: int) -> int:
    return int.from_bytes(buf[off : off + 2], "little", signed=True)


def u16_le(buf, off: int) -> int:
    return int.from_bytes(buf[off : off + 2], "little", signed=False)


def u32_le(buf, off: int) -> int:
    return int.from_bytes(buf[off : off + 4], "little", signed=False)


def i24_le(buf, off: int) -> int:
    val = buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16)
    if val & 0x800000:
        val -= 0x1000000
    return val


def parse_packet(buf: bytearray, frame_idx: int, t_mono_s: float, battery_pct):
    """Parse one BLE notification exactly like imu_rpm_logger.py.

    A notification that does not start with 0x11 is recorded as
    ``ctl_hex == "NON_0X11"`` so malformed fragments can be counted instead of
    silently disappearing.
    """
    row = {k: "" for k in CSV_FIELDS}
    row["frame_idx"] = frame_idx
    row["host_iso"] = datetime.datetime.now().isoformat(timespec="milliseconds")
    row["t_mono_s"] = f"{t_mono_s:.6f}"
    row["pkt_len"] = len(buf)
    row["battery_pct"] = "" if battery_pct is None else battery_pct

    if len(buf) < 7 or buf[0] != 0x11:
        row["ctl_hex"] = "NON_0X11"
        row["tail_len"] = len(buf)
        return row

    ctl = u16_le(buf, 1)
    dev_ms = u32_le(buf, 3)
    row["ctl_hex"] = f"0x{ctl:04x}"
    row["dev_ms"] = dev_ms

    L = 7
    n = len(buf)

    if (ctl & 0x0001) and L + 6 <= n:
        row["aX"] = i16_le(buf, L) * SCALE_ACCEL
        row["aY"] = i16_le(buf, L + 2) * SCALE_ACCEL
        row["aZ"] = i16_le(buf, L + 4) * SCALE_ACCEL
        L += 6
    if (ctl & 0x0002) and L + 6 <= n:
        row["AX"] = i16_le(buf, L) * SCALE_ACCEL
        row["AY"] = i16_le(buf, L + 2) * SCALE_ACCEL
        row["AZ"] = i16_le(buf, L + 4) * SCALE_ACCEL
        L += 6
    if (ctl & 0x0004) and L + 6 <= n:
        row["gX"] = i16_le(buf, L) * SCALE_GYRO
        row["gY"] = i16_le(buf, L + 2) * SCALE_GYRO
        row["gZ"] = i16_le(buf, L + 4) * SCALE_GYRO
        L += 6
    if (ctl & 0x0008) and L + 6 <= n:
        row["mX"] = i16_le(buf, L) * SCALE_MAG
        row["mY"] = i16_le(buf, L + 2) * SCALE_MAG
        row["mZ"] = i16_le(buf, L + 4) * SCALE_MAG
        L += 6
    if (ctl & 0x0010) and L + 8 <= n:
        row["temp_c"] = i16_le(buf, L) * SCALE_TEMP
        row["pressure"] = i24_le(buf, L + 2) * SCALE_PRESSURE
        row["height"] = i24_le(buf, L + 5) * SCALE_HEIGHT
        L += 8
    if (ctl & 0x0020) and L + 8 <= n:
        row["q_w"] = i16_le(buf, L) * SCALE_QUAT
        row["q_x"] = i16_le(buf, L + 2) * SCALE_QUAT
        row["q_y"] = i16_le(buf, L + 4) * SCALE_QUAT
        row["q_z"] = i16_le(buf, L + 6) * SCALE_QUAT
        L += 8
    if (ctl & 0x0040) and L + 6 <= n:
        row["angleX"] = i16_le(buf, L) * SCALE_ANGLE
        row["angleY"] = i16_le(buf, L + 2) * SCALE_ANGLE
        row["angleZ"] = i16_le(buf, L + 4) * SCALE_ANGLE
        L += 6
    if (ctl & 0x0080) and L + 6 <= n:
        row["offsetX"] = i16_le(buf, L) / 1000.0
        row["offsetY"] = i16_le(buf, L + 2) / 1000.0
        row["offsetZ"] = i16_le(buf, L + 4) / 1000.0
        L += 6
    if (ctl & 0x0100) and L + 5 <= n:
        row["steps"] = u32_le(buf, L)
        flags = buf[L + 4]
        row["walking"] = int(bool(flags & 0x01))
        row["running"] = int(bool(flags & 0x02))
        row["biking"] = int(bool(flags & 0x04))
        row["driving"] = int(bool(flags & 0x08))
        L += 5
    if (ctl & 0x0200) and L + 6 <= n:
        row["asX"] = i16_le(buf, L) * SCALE_ACCEL
        row["asY"] = i16_le(buf, L + 2) * SCALE_ACCEL
        row["asZ"] = i16_le(buf, L + 4) * SCALE_ACCEL
        L += 6
    if (ctl & 0x0400) and L + 2 <= n:
        row["adc_mv"] = u16_le(buf, L)
        L += 2
    if (ctl & 0x0800) and L + 1 <= n:
        gpio = buf[L]
        row["gpio_m"] = (gpio >> 4) & 0x0F
        row["gpio_n"] = gpio & 0x0F
        L += 1

    row["tail_len"] = max(0, n - L)
    return row
