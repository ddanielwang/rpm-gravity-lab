"""Offline replay self-test for the IM600 inertial observatory.

Run:
    python -m trajviz.selftest
    python -m trajviz.selftest --markdown rpm_logs/.../imu_data.csv

The complete CSV files are replayed through the exact MotionPipeline and
RpmEngine used by live SSE and browser replay.  The report checks trajectory
finiteness, quaternion normalisation, loss counters, and the RPM residual
gravity / coverage / angular-rate / regime metrics.  It intentionally contains
no activity or gait classifier.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
from pathlib import Path
import time
from typing import Any, Optional

from .pipeline import (
    MotionPipeline,
    PipelineConfig,
    VELOCITY_DECAY_TAU_S,
    ZUPT_ACC_MPS2,
    ZUPT_DWELL_S,
    ZUPT_GYRO_DPS,
)
from .rpm import RPM_WINDOW_S

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_FILES = [
    ROOT / "rpm_logs/rpm_20261220_141912/imu_data.csv",
    ROOT / "rpm_logs/rpm_20261220_142108/imu_data.csv",
]


def session_rate(csv_path: Path) -> float:
    meta_path = csv_path.with_name("session_meta.json")
    if meta_path.is_file():
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            rate = float(meta.get("rate", 0))
            if 1.0 <= rate <= 1000.0:
                return rate
        except Exception:
            pass
    # Fallback: median positive device-clock interval, ignoring holes.
    deltas: list[int] = []
    last_dev: Optional[int] = None
    with csv_path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            try:
                dev = int(float(row.get("dev_ms", "")))
            except (TypeError, ValueError):
                continue
            if last_dev is not None and dev > last_dev:
                deltas.append(dev - last_dev)
            last_dev = dev
    if deltas:
        deltas.sort()
        inferred = 1000.0 / deltas[len(deltas) // 2]
        if 1.0 <= inferred <= 1000.0:
            return round(inferred, 2)
    return 100.0


def replay(path: Path) -> dict[str, Any]:
    rate = session_rate(path)
    pipeline = MotionPipeline(PipelineConfig(rate_hz=rate))
    frames = 0
    qnorm_min = math.inf
    qnorm_max = 0.0
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            frame = pipeline.observe_row(row)
            if frame is None:
                continue
            frames += 1
            if frame["q_ok"]:
                qnorm_min = min(qnorm_min, float(frame["q_norm"]))
                qnorm_max = max(qnorm_max, float(frame["q_norm"]))
    snapshot = pipeline.snapshot()
    quality = snapshot["quality"]
    rpm = snapshot["rpm"]
    window = rpm["window"]
    session = rpm["session"]
    heatmap = rpm.get("heatmap") or {}
    counts = heatmap.get("counts") or []
    finite = all(math.isfinite(v) for v in snapshot["position"] + snapshot["velocity"])
    if snapshot["q_norm"] and not math.isfinite(float(snapshot["q_norm"])):
        finite = False
    return {
        "path": path,
        "rate": rate,
        "frames": frames,
        "rows": quality["received_frames"],
        "valid": quality["valid_frames"],
        "invalid": quality["invalid_frames"],
        "length_anomalies": quality["length_anomalies"],
        "gap_events": quality["gap_events"],
        "missing_packets": quality["missing_packets"],
        "quat_rejected": quality["quat_rejected"],
        "dev_resets": quality["dev_resets"],
        "time_resets": quality["time_resets"],
        "zupt_frames": quality["zupt_frames"],
        "zupt_events": quality["zupt_events"],
        "qnorm_min": qnorm_min if math.isfinite(qnorm_min) else 0.0,
        "qnorm_max": qnorm_max,
        "snapshot": snapshot,
        "rpm": rpm,
        "window": window,
        "session": session,
        "heatmap_covered_cells": sum(1 for count in counts if count),
        "finite": finite,
        "duration_s": round((snapshot["last_t"] or 0.0) - (snapshot["first_t"] or 0.0), 3),
        "rpm_samples_match": int(session.get("samples", 0)) == quality["valid_frames"],
    }


def passed(result: dict[str, Any]) -> bool:
    return bool(
        result["frames"] > 0
        and result["finite"]
        and result["qnorm_max"] > 0.0
        and result["rpm_samples_match"]
    )


def format_text(results: list[dict[str, Any]]) -> str:
    lines = [
        "RPM Gravity Laboratory — Measurement offline replay self-test",
        f"ZUPT: gyro<{ZUPT_GYRO_DPS:g} deg/s, acc<{ZUPT_ACC_MPS2:g} m/s², dwell={ZUPT_DWELL_S:g} s; "
        f"velocity decay tau={VELOCITY_DECAY_TAU_S:g} s",
        f"RPM window: {RPM_WINDOW_S:g} s; residual = ‖mean(A_body)‖; coverage = area-weighted 18×36 sphere grid",
        "",
    ]
    for result in results:
        snap = result["snapshot"]
        session = result["session"]
        window = result["window"]
        rpm = result["rpm"]
        lines.extend(
            [
                f"== {result['path']} ==",
                f"  rate/rows       {result['rate']:g} Hz / {result['rows']}",
                f"  valid/invalid   {result['valid']} / {result['invalid']}",
                f"  gaps / missing  {result['gap_events']} / {result['missing_packets']} (estimated)",
                f"  length/quat bad {result['length_anomalies']} / {result['quat_rejected']}",
                f"  dev/time resets {result['dev_resets']} / {result['time_resets']}",
                f"  q norm range    {result['qnorm_min']:.6f} .. {result['qnorm_max']:.6f}",
                f"  duration        {result['duration_s']:.3f} s",
                f"  ZUPT            {result['zupt_frames']} frames, {result['zupt_events']} entries",
                f"  path/disp       {snap['path_length_m']:.3f} m / {snap['displacement_m']:.3f} m",
                f"  final pos       ({snap['position'][0]:.3f}, {snap['position'][1]:.3f}, {snap['position'][2]:.3f}) m",
                f"  max speed       {snap['max_speed_mps']:.3f} m/s",
                f"  RPM samples     {session.get('samples', 0)}",
                f"  RPM session     residual={session.get('residual_g_norm', 0):.3f} m/s² "
                f"({100.0 * session.get('residual_g_ratio', 0):.1f}%g), coverage={session.get('coverage_pct', 0):.2f}%, "
                f"regime={session.get('regime', 'idle')}",
                f"  RPM gyro        mean={session.get('gyro_mean_dps', 0):.1f}, p95={session.get('gyro_p95_dps', 0):.1f}, "
                f"max={session.get('gyro_max_dps', 0):.1f} deg/s",
                f"  RPM window      residual={window.get('residual_g_norm', 0):.3f} m/s², "
                f"coverage={window.get('coverage_pct', 0):.2f}%, samples={window.get('samples', 0)}",
                f"  heatmap         {result['heatmap_covered_cells']} of 648 cells hit",
                f"  RPM sample check {'PASS' if result['rpm_samples_match'] else 'FAIL'}",
                f"  finite          {'PASS' if result['finite'] else 'FAIL'}",
                "",
            ]
        )
    overall = all(passed(result) for result in results)
    lines.append("RESULT: PASS" if overall else "RESULT: FAIL")
    return "\n".join(lines)


def format_markdown(results: list[dict[str, Any]]) -> str:
    lines = [
        "# 离线回放与 RPM 指标自检",
        "",
        "本报告由 `python -m trajviz.selftest --markdown ...` 生成。完整 CSV 使用与实时 SSE、",
        "浏览器回放相同的 `MotionPipeline` 与 `RpmEngine` 重放；RPM 计算完全不使用空间平移积分。",
        "",
        f"- 生成时间：{time.strftime('%Y-%m-%d %H:%M:%S')}",
        f"- ZUPT：陀螺 `<{ZUPT_GYRO_DPS:g} deg/s`，动态加速度 `<{ZUPT_ACC_MPS2:g} m/s²`，"
        f"连续驻留 `{ZUPT_DWELL_S:g} s`",
        f"- 速度衰减时间常数：`{VELOCITY_DECAY_TAU_S:g} s`",
        f"- RPM 滚动窗口：`{RPM_WINDOW_S:g} s`；残余重力 `‖mean(A_body)‖`；覆盖率按 18×36 球面网格面积加权",
        "- 约束：**无外部定位，仅为惯性相对轨迹**",
        "",
    ]
    for result in results:
        snap = result["snapshot"]
        session = result["session"]
        window = result["window"]
        lines.extend(
            [
                f"## {result['path'].name} — `{result['path'].parent.name}`",
                "",
                "| 指标 | 结果 |",
                "| --- | --- |",
                f"| 采样率 / CSV 行数 | {result['rate']:g} Hz / {result['rows']} |",
                f"| 有效帧 / 异常帧 | {result['valid']} / {result['invalid']} |",
                f"| 丢帧事件 / 估算缺失 | {result['gap_events']} / {result['missing_packets']} |",
                f"| 长度异常 / 四元数拒绝 | {result['length_anomalies']} / {result['quat_rejected']} |",
                f"| dev_ms 重置 / 时间重置 | {result['dev_resets']} / {result['time_resets']} |",
                f"| 四元数原始范数范围 | {result['qnorm_min']:.6f} – {result['qnorm_max']:.6f} |",
                f"| 有效时长 | {result['duration_s']:.3f} s |",
                f"| ZUPT 帧数 / 进入次数 | {result['zupt_frames']} / {result['zupt_events']} |",
                f"| 路径 / 位移 | {snap['path_length_m']:.3f} m / {snap['displacement_m']:.3f} m |",
                f"| 最终相对位置 | ({snap['position'][0]:.3f}, {snap['position'][1]:.3f}, {snap['position'][2]:.3f}) m |",
                f"| 最大速度 | {snap['max_speed_mps']:.3f} m/s |",
                f"| RPM 会话残余重力 | {session.get('residual_g_norm', 0):.3f} m/s² "
                f"（{100.0 * session.get('residual_g_ratio', 0):.1f}%g） |",
                f"| RPM 会话覆盖率 | {session.get('coverage_pct', 0):.2f}% |",
                f"| RPM 窗口覆盖率 | {window.get('coverage_pct', 0):.2f}% |",
                f"| 旋转状态（会话） | `{session.get('regime', 'idle')}` |",
                f"| 陀螺 mean / p95 / max | {session.get('gyro_mean_dps', 0):.1f} / "
                f"{session.get('gyro_p95_dps', 0):.1f} / {session.get('gyro_max_dps', 0):.1f} deg/s |",
                f"| 热图命中网格 | {result['heatmap_covered_cells']} / 648 |",
                f"| RPM 样本数一致 | {'PASS' if result['rpm_samples_match'] else 'FAIL'} |",
                f"| 数值有限性 | {'PASS' if result['finite'] else 'FAIL'} |",
                "",
            ]
        )
    lines.append("## 结论")
    lines.append("")
    lines.append("`RESULT: PASS`" if all(passed(result) for result in results) else "`RESULT: FAIL`")
    lines.append("")
    lines.append("空间模式路径与位移是相对惯性结果，不代表真实定位精度；RPM 模式仅评估机体系重力矢量与旋转统计。")
    return "\n".join(lines)


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Offline replay and RPM metric self-test")
    parser.add_argument("files", nargs="*", type=Path)
    parser.add_argument("--markdown", action="store_true")
    args = parser.parse_args(argv)
    files = args.files or DEFAULT_FILES
    results = []
    for path in files:
        results.append(replay(path))
    output = format_markdown(results) if args.markdown else format_text(results)
    print(output)
    return 0 if all(passed(result) for result in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
