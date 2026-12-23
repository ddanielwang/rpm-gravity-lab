# RPM Gravity Laboratory — RPM Preflight

**English:** The RPM Preflight module of RPM Gravity Laboratory: a bilingual, browser-based 3D pre-flight simulator for Random Positioning Machines. It predicts gravity-direction trajectories, dwell heat, residual-gravity convergence, centrifugal acceleration and sampling risk before a real experiment begins. This repository also ships the Inertia Measurement and Figures & Report modules; the combined site is described in [README.md](README.md).

**中文：** RPM 重力实验平台的 **RPM Preflight** 模块：面向随机定位机（RPM）的浏览器端中英双语三维实验前预测工具。在真实实验开始前，预测重力方向轨迹、停留热力、残余重力收敛、离心加速度与采样风险。本仓库同时包含 Inertia Measurement 与 Figures & Report 模块；完整站点说明见 [README.md](README.md)。

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Three.js](https://img.shields.io/badge/Three.js-r187-000000?logo=three.js&logoColor=white)](https://threejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![WebGL 2](https://img.shields.io/badge/WebGL-2-990000)](https://www.khronos.org/webgl/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Repository:** [https://github.com/ddanielwang/rpm-gravity-lab](https://github.com/ddanielwang/rpm-gravity-lab)  
**Clone:** `git clone https://github.com/ddanielwang/rpm-gravity-lab.git`  
**Status:** v1.0.0 · pre-release  
**Runtime:** static SPA · no backend · local-only computation  
**License:** MIT © 2026 Duaner Daniel Wang / ddanielwang

**Companion modules:** this repository also contains the Inertia Measurement module (live BLE, generic CSV import, cumulative taSMG, GVT and publication studio) and the online Figures & Report service. This file is the detailed RPM Preflight reference; see [README.md](README.md) for the whole platform.

| English UI | Chinese UI / 中文界面 |
|:---:|:---:|
| ![English UI](docs/preview-en.png) | ![中文界面](docs/preview-zh.png) |

| Experiment Report (EN) | 实验评估报告（中文） |
|:---:|:---:|
| ![Experiment Report](docs/preview-report-en.png) | ![中文实验评估报告](docs/preview-report-zh.png) |

| Figure Lab (EN) |
|:---:|
| ![Figure Lab](docs/preview-figurelab-en.png) |

| Mobile strategy cards / 移动端策略卡片 (390 px) |
|:---:|
| ![Mobile strategy cards](docs/preview-report-mobile.png) |

---

## Contents / 目录

1. [Overview / 项目定位](#overview)
2. [Features / 功能特性](#features)
3. [Quick Start / 快速开始](#quick-start)
4. [Project Structure / 项目结构](#structure)
5. [Architecture / 技术架构](#architecture)
6. [Physics and Mathematics / 物理与数学模型](#physics)
7. [Heat and Performance / 热力与性能](#performance)
8. [Internationalization / 国际化设计](#i18n)
9. [Presets / 预设场景](#presets)
10. [Experiment Report and Export / 实验评估报告与导出](#reports)
11. [Interaction, Shortcuts and Accessibility / 交互、快捷键与可访问性](#interaction)
12. [Quality Verification / 质量验证](#quality)
13. [Deployment / 部署](#deployment)
14. [Known Limitations / 已知边界](#limitations)
15. [Contributing / 贡献](#contributing)
16. [License / 许可](#license)
17. [Third-Party Dependencies / 第三方依赖](#third-party)

---

<a id="overview"></a>
## 1. Overview / 项目定位

**English**

RPM Gravity Laboratory — RPM Preflight is a completely client-side pre-flight prediction and visualization application. It does not control hardware and does not replace metrology calibration. It converts rotation parameters into observable, comparable and exportable evidence about the gravity-direction distribution.

It is designed for:

- rapid screening and parameter rehearsal of RPM / clinostat protocols;
- comparing the directional-averaging capability of single-axis and dual-axis schedules;
- early identification of centrifugal, sampling and speed-ratio resonance risks;
- 3D explanation for lab meetings, supplementary material and teaching;
- rejecting unsuitable duration, speed-ratio or angular-speed combinations before occupying the instrument.

It is explicitly not intended for:

- closed-loop RPM control, condition monitoring or safety interlocks;
- metrology-grade gravity measurement, accelerometer calibration or uncertainty evaluation;
- complete modeling of fluid effects, vibration, motor backlash, active sample response or biological effects;
- clinical, production or regulatory compliance conclusions.

**中文**

RPM Gravity Laboratory — RPM Preflight是一个完全运行在浏览器中的实验前预测与可视化应用。它不控制硬件，也不替代计量校准；它把“旋转参数”转换为可观察、可比较、可导出的重力方向分布证据。

它适合：

- RPM / 回转器实验方案的快速筛选与参数预演；
- 单轴与双轴旋转方向平均能力的对比；
- 离心加速度、采样步长、速比共振等工程风险的早期识别；
- 组会、论文补充材料与教学中的三维解释；
- 在真正占用设备之前，排除明显不合理的时长、速比或角速度组合。

它明确不承担：

- 实际 RPM 的闭环控制、状态监测或安全联锁；
- 计量级重力测量、加速度计标定或不确定度评定；
- 流体、振动、电机回差、样品主动响应或生物学效应的完整建模；
- 临床、生产或法规用途的合规结论。

---

<a id="features"></a>
## 2. Features / 功能特性

**English**

- **Strict SO(3) rigid-body rotation**: 3×3 orthogonal matrix composition, with no angle-addition shortcuts.
- **Single-axis mode**: starts at `+Z` about the fixed `+Y` axis; clockwise / counter-clockwise; numeric turns (0.05–100) or a custom spin duration. Quick 1/4, 3/4 and 1 turn chips were removed.
- **Dual-axis mode**: outer `+X` and inner `+Y` at constant rates using the RPM Workbench/Wadhwa two-frame convention; strict 1:1, deterministic irrational 1:√2, custom x:y ratio and independent angular rates.
- **Synchronized twin-sphere comparison**: single and dual modes share one timeline; compare side-by-side or expand either sphere.
- **Animated path growth**: the red GVT trajectory and dwell heat grow together. The current-vector highlight and per-sphere marker were removed.
- **Warm dwell palette**: pale ivory, warm yellow, amber, orange, deep red and darkest warm brown; darker always means more accumulated dwell.
- **Fixed heat scale**: normalization uses the full-run peak, so colours deepen monotonically instead of jumping when the current maximum changes.
- **Live diagnostics**: neighborhood coverage, maximum local dwell, peak-to-mean ratio, residual gravity `|ḡ(t)|`, accumulated turns, arc per sample and centrifugal acceleration.
- **Tail-cycle mean**: an endpoint-robust companion metric under the live diagnostics table. It averages `|ḡ(t)|` over the last complete rotation (single) or common period (dual) inside the final 10% of the run; when one period exceeds 10% (or a dual schedule has no common period), it shows `Phase-sensitive` instead of a value. Exact integer-turn cancellation at full-period boundaries was verified as mathematical (not truncation, out-of-range access or division by zero).
- **Convergence chart**: a single SVG compares single- and dual-axis residual gravity and highlights the current playhead.
- **Integrated principles guide**: a top-bar Guide opens bilingual tabs for plain-language Principles & Algorithms and the coordinate/physics reference, including the idealized experiment-report boundary.
- **Control-strategy experiment report**: one batch report evaluates the current custom setup, all built-in presets and a literature-inspired reference matrix (slow/medium non-harmonic dual-axis, equal-speed 1:1 loop and r = 0 / 35 mm variants) without manual playback.
- **Scientific comparison table**: mode, outer/inner angular speed in °/s and rad/s, γ or single-axis target angle, T/Δt, offset r, ideal finite-window taSMG in g/mg/scientific notation, coverage, peak/mean, active-spin centrifuge and a gravity-state screening class.
- **Physics and sampling warnings**: centrifugal acceleration, single-axis residual, partial arcs, post-sweep hold, rational resonance, insufficient coverage and pole accumulation.
- **Report-only strategy matrix**: the Experiment Report retains the built-in preset strategy definitions for comparison, while the control panel no longer exposes preset cards.
- **Complete bilingual UI**: every label, 3D HUD, colourbar, chart, warning, modal, preset and exported report follows the selected language in real time.
- **Bilingual scientific exports**: Markdown pre-assessment, canonical-header CSV for Excel/Python/Origin and extended JSON; the JSON preserves the existing report structure and appends the full strategy matrix. All exports share the same rows as the web table.
- **GVT image export**: each sphere has a one-click 2400 × 2400 PNG export of the trajectory, axes and heat, with a selectable white or transparent background.
- **Figure lab**: custom time ranges for cumulative taSMG (linear/log), ideal 3-axis acceleration and gyro, arbitrary-range GVT capture, editable y-axis limits, 1600–3200 px publication PNG export and an ideal-theory CSV export for use in Figures & Report.
- **Unified light interface**: the RPM Preflight module is styled for the RPM Gravity Laboratory light workspace, uses text-only branding, hides range sliders in favour of numeric fields, and links to Home / Inertia Measurement when served by the local lab server. The GVT sphere background is selectable white or transparent.
- **Full interaction**: drag-to-orbit, scroll-to-zoom (without the on-canvas hint), six view presets, play/pause/replay, draggable timeline, custom 0.1×–1000× speed and two layer toggles (heat and trajectory).
- **Responsive and accessible**: three-column desktop, two-column tablet, single-column mobile; keyboard shortcuts, accessible labels, reduced-motion fallback and a localized WebGL failure message.
- **No randomness**: trajectories, heat and diagnostics are fully deterministic.
- **Frontend-only and privacy-friendly**: no backend, accounts, analytics or external APIs. Parameters and reports never leave the browser.

**中文**

- **严格 SO(3) 刚体旋转**：使用 3×3 正交矩阵合成，不做角度加减近似。
- **单轴模式**：绕固定 `+Y` 轴从 `+Z` 出发；支持顺时针 / 逆时针；数值圈数（0.05–100）或自定义旋转时长。已移除 1/4、3/4、1 圈快捷按钮。
- **双轴模式**：采用 RPM Workbench / Wadhwa 双框架约定，外轴 `+X`、内轴 `+Y` 恒速合成；支持严格同速 1:1、确定性无理数 1:√2、自定义 x:y 速比与双轴独立角速度。
- **同步双球对比**：单轴与双轴共享同一条播放时间轴；支持并排、单轴放大、双轴放大。
- **动态轨迹生长**：红色 GVT 轨迹与停留热力同步生长；当前矢量高亮与球面当前标记已移除。
- **暖色系停留热力**：从浅暖象牙、鹅黄、暖橙、深红到最深暖暗红棕；颜色越深始终表示累计停留越久。
- **固定色标**：热力归一化使用全程峰值，播放时颜色只会持续加深，不会因为当前最大值变化而回跳。
- **实时诊断**：邻域覆盖率、最大局部停留、峰值/均值比、残余重力 `|ḡ(t)|`、累计圈数、采样弧长与离心加速度。
- **尾段周期均值**：实时诊断表下方的抗端点指标。对总时长最后 10% 内最后一个完整旋转（单轴）或共同周期（双轴）的 `|ḡ(t)|` 求均值；若一个周期超过 10%（或双轴没有共同周期），则显示 `Phase-sensitive` 而不显示数值。已确认整周期边界上的精确抵消是数学现象，而不是截断、越界访问或除零。
- **收敛折线图**：同一张 SVG 图比较单轴与双轴时间平均残余重力，并高亮当前播放头。
- **整合式原理说明**：顶栏“原理与说明”提供“原理与算法 / 坐标规则”两个双语标签页，并新增实验报告理想化边界。
- **控制策略实验评估报告**：一次性批量评估当前自定义配置、全部内置预设与文献启发参考矩阵（慢速/中速非谐波双轴、同速 1:1 闭环、r = 0 / 35 mm 变体），无需逐个播放预设。
- **科研化对比表**：运动模式、内外轴 °/s 与 rad/s、γ 或单轴目标角、T/Δt、偏心距 r、有限窗口理想 taSMG（g / mg / 科学计数法）、覆盖率、峰均比、转动阶段离心估算与重力状态筛选标签。
- **物理与采样提示**：离心加速度、单轴残余、部分圆弧、扫描后保持、速比共振、覆盖不足与极点累积等。
- **报告专用策略矩阵**：实验报告保留内置预设策略定义用于对比；控制面板不再显示预设卡片。
- **完整中英双语**：所有标签、3D HUD、色标、图表、警示、弹窗、预设与导出报告都随语言实时切换。
- **双语科研导出**：Markdown 实验预评估、规范英文表头的 CSV（便于 Excel / Python / Origin）以及扩展 JSON；JSON 保留既有报告结构并追加完整策略矩阵。所有导出与网页表格使用同一组行数据。
- **GVT 图片导出**：每个球提供一键导出轨迹、坐标轴与热力的 2400 × 2400 PNG，背景可选白色或透明。
- **图像工作台**：任意时间段累积 taSMG（线性/对数）、理想三轴加速度与角速度、任意时间段 GVT 捕获、可编辑纵轴范围、1600–3200 px 发表级 PNG 导出，以及可导出到测量图像工作室的理论 CSV。
- **统一浅色界面**：RPM Preflight 模块适配 RPM Gravity Laboratory 浅色工作区，品牌仅保留文字，参数控制台隐藏滑杆而保留数值输入；由本地实验平台服务时显示 Home / Inertia Measurement / Figures & Report 导航。GVT 球体背景可选白色或透明。
- **完整交互**：鼠标拖拽旋转、滚轮缩放（不显示画布内提示文字）、六种视角、播放/暂停/重播、可拖拽进度条、0.1×–1000× 自定义倍速与两个图层开关（热力与轨迹）。
- **响应式与可访问性**：桌面三栏、平板双栏、手机单栏；键盘快捷键、可访问标签、减少动效降级与本地化 WebGL 失败提示。
- **无随机性**：轨迹、热力与诊断完全确定。
- **纯前端与隐私友好**：无后端、无账号、无分析脚本、无外部 API；参数与报告不会离开浏览器。

#### Parameter ranges and defaults / 参数范围与默认值

| Parameter | Range | Default |
| --- | --- | --- |
| Simulation duration | 1–604800 s (sample cap still applies) | 60 s |
| Time step Δt | 0.002–0.2 s | 0.01 s |
| Sample offset r | 0–100 mm | 20 mm |
| Neighborhood radius | 2–30° | 10° |
| Single-axis turns | 0.05–100 turns | 0.25 turn |
| Single-axis spin duration | 1–604800 s | 60 s |
| Single-axis angular speed | 0.1–400 °/s (unit-converted) | 1.5 °/s |
| Dual-axis ratio ω₂/ω₁ | −5 to 5 | √2 |
| Dual-axis outer ω₁ | 0.1–400 °/s | 120 °/s |
| Dual-axis inner ω₂ | 0.1–400 °/s (independent mode) | 169.706 °/s |
| Angular speed unit | °/s, rpm, rad/s | °/s |
| Speed input precision | up to 6 decimal places | 6 display digits |
| Dual speed ratio | x:y = outer:inner (signed y) | 1 : √2 |
| Playback speed | 0.1×–1000× custom | 1× |

| 参数 | 范围 | 默认值 |
| --- | --- | --- |
| 仿真时长 | 1–604800 s（仍受样本上限约束） | 60 s |
| 时间步长 Δt | 0.002–0.2 s | 0.01 s |
| 样本偏心距 r | 0–100 mm | 20 mm |
| 邻域角半径 | 2–30° | 10° |
| 单轴旋转圈数 | 0.05–100 圈 | 0.25 圈 |
| 单轴旋转时长 | 1–604800 s | 60 s |
| 单轴角速度 | 0.1–400 °/s（按当前单位换算） | 1.5 °/s |
| 双轴速比 ω₂/ω₁ | −5 至 5 | √2 |
| 双轴外轴 ω₁ | 0.1–400 °/s | 120 °/s |
| 双轴内轴 ω₂ | 0.1–400 °/s（独立模式） | 169.706 °/s |
| 角速度单位 | °/s、rpm、rad/s | °/s |
| 速度输入精度 | 最高 6 位小数 | 显示 6 位 |
| 双轴速比 | x:y = 外轴:内轴（y 可带符号） | 1 : √2 |
| 播放倍速 | 0.1×–1000× 自定义 | 1× |

A negative dual-axis ratio counter-rotates the inner axis. Changes that affect the trajectory or heat trigger a debounced 150 ms rebuild and reset the playhead to 0 s; unit and offset changes only affect display and the centrifugal estimate.

双轴速比为负值时，内轴反向旋转。影响轨迹或热力的参数变更会触发 150 ms 防抖重建，并从 0 s 重置播放头；单位与偏心距仅影响显示和离心估算，不重建轨迹。

---

<a id="quick-start"></a>
## 3. Quick Start / 快速开始

**English**

Requirements:

- Node.js `^20.19.0` or `>=22.12.0` (required by Vite 8)
- npm ≥ 10
- a modern browser with WebGL 2 (current stable Chrome, Edge, Firefox or Safari)

From the repository root:

```bash
git clone https://github.com/ddanielwang/rpm-gravity-lab.git
cd rpm-gravity-lab
npm install
npm run dev
```

Default URL: [http://127.0.0.1:5173/](http://127.0.0.1:5173/)

Production build and preview:

```bash
npm run build
npm run preview
# http://127.0.0.1:4173/
```

If `~/.npm` is not writable in your environment:

```bash
npm install --cache .npm-cache
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server with HMR |
| `npm run build` | Run `tsc --noEmit` and build the static site into `dist/` |
| `npm run preview` | Preview the production build |

**中文**

环境要求：

- Node.js `^20.19.0` 或 `>=22.12.0`（Vite 8 要求）
- npm ≥ 10
- 支持 WebGL 2 的现代浏览器（Chrome、Edge、Firefox、Safari 最新稳定版）

从仓库根目录开始：

```bash
git clone https://github.com/ddanielwang/rpm-gravity-lab.git
cd rpm-gravity-lab
npm install
npm run dev
```

默认访问地址：[http://127.0.0.1:5173/](http://127.0.0.1:5173/)

生产构建与本地预览：

```bash
npm run build
npm run preview
# http://127.0.0.1:4173/
```

如果当前环境的 `~/.npm` 缓存不可写：

```bash
npm install --cache .npm-cache
```

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器，支持 HMR |
| `npm run build` | 执行 `tsc --noEmit` 类型检查，并生成 `dist/` |
| `npm run preview` | 预览生产构建 |

No environment variables, database or server are required. The build output is a static bundle suitable for any static host.

无需环境变量、数据库或服务端。构建产物是纯静态文件，可直接部署到任意静态托管平台。

---

<a id="structure"></a>
## 4. Project Structure / 项目结构

```text
rpm-gravity-lab/
├─ docs/
│  ├─ preview-zh.png
│  ├─ preview-en.png
│  ├─ preview-report-zh.png
│  ├─ preview-report-en.png
│  └─ preview-report-mobile.png
├─ public/
│  └─ favicon.svg
├─ src/
│  ├─ components/
│  │  ├─ AnalysisPanel.tsx
│  │  ├─ ControlPanel.tsx
│  │  ├─ CoordinateModal.tsx
│  │  ├─ ExperimentReportModal.tsx
│  │  ├─ Header.tsx
│  │  ├─ Icon.tsx
│  │  ├─ ResidualChart.tsx
│  │  ├─ SphereView.tsx
│  │  ├─ Stage.tsx
│  │  └─ ui.tsx
│  ├─ i18n/
│  │  ├─ en.ts
│  │  ├─ index.tsx
│  │  └─ zh.ts
│  ├─ physics/
│  │  ├─ math.ts
│  │  └─ simulation.ts
│  ├─ three/
│  │  └─ RpmScene.ts
│  ├─ App.tsx
│  ├─ experimentReport.ts
│  ├─ main.tsx
│  ├─ presets.ts
│  ├─ report.ts
│  ├─ styles.css
│  ├─ types.ts
│  └─ warnings.ts
├─ index.html
├─ package.json
├─ package-lock.json
├─ tsconfig.json
├─ vite.config.ts
├─ LICENSE
└─ README.md
```

**English**

| File | Responsibility |
| --- | --- |
| `src/App.tsx` | Parameter state, shared playback clock, report orchestration and custom playback controls |
| `src/experimentReport.ts` | Deterministic current/preset/literature strategy matrix, finite-window taSMG, classification, Markdown/CSV generation |
| `src/components/ExperimentReportModal.tsx` | Bilingual experiment-report drawer, table/card layout, strategy build state and MD/CSV/JSON export actions |
| `src/physics/math.ts` | `Mat3`, SO(3) multiplication, `Ry` / `Rz`, physical-to-Three.js coordinate mapping |
| `src/physics/simulation.ts` | Trajectory sampling, spherical dwell kernel, snapshots, prefix sums, diagnostics, centrifugal estimate |
| `src/three/RpmScene.ts` | Per-sphere scene, heat texture, red path line, camera framing |
| `src/components/Stage.tsx` | Twin-sphere stage, view presets, transport bar, layer state |
| `src/components/AnalysisPanel.tsx` | Live diagnostics, convergence chart, warnings, report entry points |
| `src/components/ControlPanel.tsx` | Parameters, unit switching, x:y ratio pair, sampling metadata |
| `src/i18n/zh.ts` | Complete Chinese dictionary; source of truth for keys |
| `src/i18n/en.ts` | Complete English dictionary, enforced by `Record<keyof Dict, string>` |
| `src/report.ts` | Localized base JSON/TXT generation, additive experiment-report extension and download helpers |
| `src/warnings.ts` | Warning generation, severity, bilingual localization |
| `src/styles.css` | Visual system, responsive layout, motion and accessibility fallbacks |

**中文**

| 文件 | 说明 |
| --- | --- |
| `src/App.tsx` | 参数状态、共享播放时钟、实验报告打开与导出编排、自定义播放控制 |
| `src/experimentReport.ts` | 当前/预设/文献策略矩阵、有限窗口 taSMG、重力状态分级、Markdown/CSV 生成 |
| `src/components/ExperimentReportModal.tsx` | 双语实验评估报告抽屉、表格/移动端卡片、策略构建状态与 MD/CSV/JSON 导出 |
| `src/physics/math.ts` | `Mat3`、SO(3) 矩阵乘法、`Ry` / `Rz`、物理坐标到 Three.js 坐标的映射 |
| `src/physics/simulation.ts` | 轨迹采样、球面热力核、快照、前缀和、诊断指标、离心估算 |
| `src/three/RpmScene.ts` | 单个 3D 球场景、热力纹理、轨迹线、当前标记、矢量箭头、相机取景 |
| `src/components/Stage.tsx` | 双球舞台、视角切换、播放控制条、图层状态 |
| `src/components/AnalysisPanel.tsx` | 实时诊断表、收敛图、物理提示、报告入口 |
| `src/components/ControlPanel.tsx` | 参数控制台、单位切换、x:y 速比对、采样信息 |
| `src/i18n/zh.ts` | 中文完整字典，键的唯一来源 |
| `src/i18n/en.ts` | 英文完整字典，由 `Record<keyof Dict, string>` 强制对齐 |
| `src/report.ts` | 当前语言基础 JSON/TXT、增量实验报告扩展与下载工具 |
| `src/warnings.ts` | 警示生成、严重级别、双语本地化 |
| `src/styles.css` | 完整视觉系统、响应式布局、动效与可访问性降级 |

---

<a id="architecture"></a>
## 5. Architecture / 技术架构

```mermaid
flowchart LR
    A["Parameter state<br/>global · single · dual"] --> B["Simulation builder<br/>150 ms debounce"]
    B --> C["SO(3) trajectory<br/>Float32Array"]
    B --> D["Dwell heat grid<br/>360 × 180 + snapshots"]
    C --> E["Three.js twin spheres<br/>WebGL 2"]
    D --> E
    F["Shared playback clock<br/>timeRef · speed"] --> E
    C --> G["Residual prefix sums<br/>Float64Array"]
    D --> H["Live diagnostics<br/>coverage · dwell · peak/mean"]
    G --> H
    B --> I["Physics warnings<br/>sampling · centrifugal · resonance"]
    H --> J["Analysis panel<br/>SVG convergence chart"]
    I --> J
    J --> K["Experiment report<br/>matrix · MD / CSV / JSON"]
```

**English**

- **Vite 8** for development and static build.
- **React 19** for parameter state, component orchestration and bilingual context.
- **TypeScript 7** for strict typing, i18n key parity and physics data contracts.
- **Three.js r187** for two WebGL scenes, spherical texture, trajectory line and vector indicator.
- **Native SVG** for the convergence chart, with no extra charting dependency.
- **TypedArray** for trajectories, prefix sums, dwell grid and snapshots.

Data flow:

1. Parameters live in three state groups: `global`, `single` and `dual`.
2. After a parameter change, the app waits 150 ms and rebuilds both `SimulationData` objects.
3. The build phase creates the `Float32Array` trajectory, `Float64Array` residual prefix sums, a 360 × 180 dwell grid, about 48 heat snapshots, and final diagnostics.
4. Two `RpmScene` instances share one `timeRef` playhead and each runs its own RAF render loop.
5. During playback, each scene applies only newly reached samples, then updates the trajectory line `instanceCount` and dwell heat. The removed current-vector highlight is no longer rendered.
6. The analysis panel refreshes numbers, dwell statistics and the SVG chart at a lower rate, avoiding a full React re-render every frame.
7. The Experiment Report builder reuses the current simulations and deterministically builds preset/literature rows; all export formats consume the same report rows.
8. All computation and export happen in the browser; there is no backend, API, database, account or telemetry.

Direct Three.js scene management is used because the application needs precise control over `DataTexture` upload frequency, trajectory instance count, independent cameras, vector visibility and the exact UV-to-heat-grid correspondence.

**中文**

- **Vite 8**：开发与静态构建。
- **React 19**：参数状态、组件编排、双语上下文。
- **TypeScript 7**：严格类型检查、i18n 键对齐、物理数据结构约束。
- **Three.js r187**：双 WebGL 场景、球面纹理、轨迹线、矢量指示器。
- **原生 SVG**：收敛折线图，无额外图表依赖。
- **TypedArray**：轨迹、前缀和、热力网格与快照。

数据流：

1. 参数由三组状态构成：`global`、`single`、`dual`。
2. 参数变化后等待 150 ms 防抖，再重建两套 `SimulationData`。
3. 构建阶段一次性生成 `Float32Array` 轨迹、`Float64Array` 残余重力前缀和、360 × 180 球面热力网格、约 48 个热力快照与终点诊断。
4. 两个 `RpmScene` 共享同一个 `timeRef` 播放头，各自运行 RAF 渲染循环。
5. 播放时，每个场景只增量补算新增样本，然后更新轨迹线 `instanceCount` 与瞬时矢量。
6. 右侧分析面板以较低频率刷新数字、热力统计和 SVG 曲线，避免每帧重排整个 React 树。
7. 实验报告构建器复用当前仿真，并确定性生成预设/文献行；Markdown、CSV 与 JSON 均消费同一组报告行。
8. 所有计算与导出都在浏览器完成；没有后端、API、数据库、账号或遥测。

项目直接管理 Three.js 场景，是因为需要精确控制热力 `DataTexture` 更新频率、轨迹实例数、双场景独立相机、矢量可见性，以及自定义球面 UV 与热力网格的逐格对应。

---

<a id="physics"></a>
## 6. Physics and Mathematics / 物理与数学模型

**English**

The sphere shows the unit gravity direction in the sample frame, `g_body(t)`. `+Z` is north, `−Z` is south, `XY` is the equatorial plane. The visualization starts from `g₀ = (0, 0, 1)`, so every trajectory begins at the top. Coordinates are right-handed. Single-axis clockwise is defined as viewed from the front (`−Y`) toward the origin: the top moves toward screen-right.

Single-axis rotation about the fixed `+Y` axis:

```text
g_body(t) = Ry(θ(t)) · g₀
θ(t) = min(ω · t, θ_target)
```

If the target angle is reached before the run ends, the final attitude is held. Stationary dwell during the hold contributes to heat and residual gravity; the UI raises a post-sweep hold note. The path lies on the `XZ` great circle.

Dual-axis rotation with outer `+X` and inner `+Y`, following the RPM Workbench / Wadhwa two-frame convention:

```text
R_active(t) = Rx(ω₁t) · Ry(ω₂t)     (body-to-lab)
g_body(t) = R_activeᵀ(t) · g₀
```

`ω₁` is the outer rate (X) and `ω₂` is the inner rate (Y). The ratio is δ = `ω₂ / ω₁`; the UI accepts a signed pair x:y = outer:inner, with x:y = 1:√2 corresponding to δ = √2. Negative y counter-rotates the inner axis. The app keeps `g₀ = +Z` so its coordinate and camera conventions remain unchanged; this is the antipode of the `-Z` gravity form and has the same time-averaged magnitude. A 1:1 ratio is rational and repeats; 1:√2 is a deterministic irrational ratio producing quasi-periodic, non-closing traversal within a finite run. No `Math.random` is used.

Dwell kernel: the heat grid is 360 × 180. Each sample distributes a smooth cone of weight inside angular radius `R_n`:

```text
weight = (1 − (1 − cos d) / (1 − cos R_n))²
```

`d` is the spherical angle between the grid-cell centre and the instantaneous direction. Each sample is weighted by `dt`, so heat represents accumulated dwell weight in seconds rather than a visit count.

Diagnostics:

- **Neighborhood coverage**: area-weighted fraction of the sphere with non-zero dwell weight.
- **Maximum local dwell**: largest accumulated dwell weight in the heat grid.
- **Peak-to-mean ratio**: peak cell dwell ÷ area-weighted mean dwell over covered cells.
- **Residual gravity**:

```text
ḡ(t) = (1/t) ∫₀ᵗ g_body(τ) dτ      (trapezoidal integration in the code)
|ḡ(t)| = || ḡ(t) ||₂
```

This is the magnitude of the finite-window vector mean, not the average of magnitudes. The implementation uses trapezoidal integration over the uniform sampling grid, matching the Workbench/Wadhwa convention; it does not double-weight both interval endpoints. It need not decrease monotonically: a single-axis schedule that completes whole turns can cancel almost exactly; a closed rational dual loop can have a non-zero centroid; and a quasi-periodic dual schedule may still be in an incomplete phase window. A dual value larger than single is therefore a geometric/finite-time effect, not automatically a bug. A post-target single-axis hold is included in the average.

Centrifugal and sampling estimates:

```text
a_c = r · ω_eff²
ω_eff = ω                  (single axis)
ω_eff = √(ω₁² + ω₂²)      (dual axis)
max arc per sample = ω_max · Δt
```

Above 2° per sample the UI raises a sampling note; above 5° it raises a critical sampling warning. Centrifugal acceleration triggers graduated notes around 3 mg, 30 mg and 100 mg. The centrifugal value is an active-spin order-of-magnitude estimate; during a stationary hold the instantaneous value is zero.

Pole dwell is higher because latitude-circle radius contracts with `sin θ`; uniform sampling covers less physical area near the poles. This is a geometric effect, not random noise.

**中文**

球面表示样本坐标系中的单位重力方向 `g_body(t)`。`+Z` 为北极，`−Z` 为南极，`XY` 为赤道平面。可视化采用 `g₀ = (0, 0, 1)` 作为初始参考方向，因此所有轨迹从顶部出发。使用右手坐标系。单轴的顺时针定义为：从正前方向（`−Y`）看向原点时，顶部向屏幕右侧旋转。

单轴绕固定 `+Y` 轴旋转：

```text
g_body(t) = Ry(θ(t)) · g₀
θ(t) = min(ω · t, θ_target)
```

达到目标角度后，若仿真尚未结束，则保持最终姿态。保持阶段的静止停留同样计入热力与残余重力，界面会给出“扫描后保持”提示。轨迹位于 `XZ` 大圆平面内。

双轴采用 RPM Workbench / Wadhwa 双框架约定，外轴 `+X`、内轴 `+Y`：

```text
R_active(t) = Rx(ω₁t) · Ry(ω₂t)     （体坐标系→实验室坐标系）
g_body(t) = R_activeᵀ(t) · g₀
```

`ω₁` 为外轴（X）角速度，`ω₂` 为内轴（Y）角速度。速比 δ = `ω₂ / ω₁`；界面按 x:y = 外轴:内轴输入，1:√2 对应 δ = √2。y 为负表示内轴反向旋转。程序保持 `g₀ = +Z` 以保留原有坐标与相机约定；这是 `-Z` 重力形式在球面上的对跖点，时间平均模长相同。1:1 为有理数速比，路径闭合重复；1:√2 为确定性无理数速比，在有限时间内形成非闭合、拟周期遍历。全程不使用 `Math.random`。

停留热力核：球面网格为 360 × 180。每个时间样本在角半径 `R_n` 内使用平滑锥形权重：

```text
weight = (1 − (1 − cos d) / (1 − cos R_n))²
```

其中 `d` 为网格中心与瞬时方向的球面角。每个样本按 `dt` 加权累加，因此热力表示累计停留权重（s），而不是访问次数。

诊断指标：

- **邻域覆盖率**：按球面面积加权，统计停留权重非零的球面比例。
- **最大局部停留**：热力网格中的最大累计停留权重。
- **峰值/均值比**：峰值格停留 ÷ 覆盖区面积加权平均停留。
- **残余重力**：

```text
ḡ(t) = (1/t) ∫₀ᵗ g_body(τ) dτ      （代码采用梯形积分）
|ḡ(t)| = || ḡ(t) ||₂
```

这是有限时间窗口内矢量平均的模长，不是标量模长的平均。实现采用均匀采样网格上的梯形积分，与 Workbench / Wadhwa 约定一致，不再给两个区间端点重复全权重。它不保证单调下降：单轴完成整数圈时可能几乎精确抵消；有理数双轴闭环的几何质心可能不为零；无理数双轴也可能尚未完成相位遍历。因此“双轴高于单轴”可能是几何/有限时长效应，不应直接判定为程序错误。单轴到达目标角后的静止保持也会计入平均。

离心与采样估算：

```text
a_c = r · ω_eff²
ω_eff = ω                  （单轴）
ω_eff = √(ω₁² + ω₂²)      （双轴）
每步最大弧长 = ω_max · Δt
```

每步弧长超过 2° 时触发采样提示，超过 5° 时触发关键采样警示。离心加速度在 3 mg、30 mg、100 mg 等级别触发不同严重程度提示；它是转动阶段的量级估算，静止保持阶段的瞬时值为 0。

极点停留更高，是因为纬线半径随 `sin θ` 收缩；均匀采样在极点附近覆盖的球面面积更小。这是球面几何效应，不是随机噪声。

---

<a id="performance"></a>
## 7. Heat and Performance / 热力与性能

**English**

Precomputation uses TypedArrays:

- trajectory: `Float32Array`, length `sampleCount × 3`;
- residual prefix sums: `Float64Array`, enabling O(1) `|ḡ(t)|` queries;
- heat: `Float32Array`, 360 × 180;
- snapshots: approximately 48 `Float32Array` copies.

Incremental heat and snapshot restore:

- normal playback processes only newly reached samples;
- an update is capped at **8,192 samples**; beyond that, the nearest snapshot is restored and at most one snapshot interval is replayed;
- timeline dragging, duration changes and large jumps never replay the whole run;
- snapshot density adapts to the sample count.

Render-side optimization:

- the trajectory line uses at most **9,000 vertices**; long runs are decimated in time while heat uses every sample;
- the heat `DataTexture` updates at roughly **30 Hz**;
- diagnostics scan at roughly **6 Hz**;
- the colour scale is fixed to the full-run peak;
- both spheres share `timeRef` but render in separate scenes.

The run is capped at **320,000** samples. If `duration / dt` exceeds the budget, the effective `Δt` is enlarged automatically and reported in the UI.

Measured performance in headless Chrome with SwiftShader (software WebGL), 1440 × 857 viewport. Real hardware is typically faster.

| Scenario | Duration | Requested Δt | Samples | Build | Playback |
| --- | ---: | ---: | ---: | ---: | --- |
| Default 1:√2 comparison | 60 s | 0.01 s | 6,001 | ~0.1 s | 60 FPS |
| Dense long run | 1800 s | 0.02 s | 90,001 | ~1.1 s | 0.1×–1000× custom; 50× benchmark ~60 FPS |

**中文**

预计算使用 TypedArray：

- 轨迹：`Float32Array`，长度为 `sampleCount × 3`；
- 残余重力前缀和：`Float64Array`，支持 O(1) 查询任意时刻的 `|ḡ(t)|`；
- 热力：`Float32Array`，360 × 180；
- 快照：约 48 个 `Float32Array` 副本。

增量补热与快照恢复：

- 正常播放只处理播放头新增的样本；
- 单次更新最多 **8192 步**；超过该上限时，从最近快照恢复并补算一个快照间隔；
- 拖动进度条、切换仿真长度或大幅跳转不会全量重放；
- 快照数量按样本数自适应。

渲染侧优化：

- 轨迹线最多 **9,000 个顶点**；长时仿真按等时间间隔抽稀，热力仍按完整样本累加；
- 热力 `DataTexture` 以约 **30 Hz** 更新；
- 诊断统计以约 **6 Hz** 扫描；
- 色标固定为全程峰值；
- 双球共享 `timeRef`，但分别在独立场景中渲染。

单次仿真最多 **320,000** 个样本。如果 `duration / dt` 超过预算，系统自动放大有效 `Δt` 并在界面中报告。

headless Chrome + SwiftShader（软件 WebGL）、1440 × 857 视口下的实测性能如下；实际设备通常更快。

| 场景 | 时长 | 请求 Δt | 样本数 | 构建耗时 | 播放 |
| --- | ---: | ---: | ---: | ---: | --- |
| 默认 1:√2 对比 | 60 s | 0.01 s | 6,001 | 约 0.1 s | 60 FPS |
| 长时密集覆盖 | 1800 s | 0.02 s | 90,001 | 约 1.1 s | 0.1×–1000× 自定义；50× 基准约 60 FPS |

---

<a id="i18n"></a>
## 8. Internationalization / 国际化设计

**English**

- **Single source of truth**: `src/i18n/zh.ts` defines every key and exports the `Dict` type.
- **Compile-time completeness**: `src/i18n/en.ts` is typed as `Record<keyof Dict, string>`; missing, misspelled or extra keys fail the TypeScript build.
- **Provider**: `I18nProvider` exposes `t(key, vars)`, `num(value, digits)`, `dateTime(date)`, `setLocale` and `toggleLocale`.
- **Live switching**: the `中文 / EN` control updates every React component and 3D HUD without reload.
- **Remembered choice**: stored in `localStorage` under `rpm-gravity-lab.locale`; default is Chinese.
- **Numbers and dates**: `Intl.NumberFormat` / `Intl.DateTimeFormat`, using `zh-CN` or `en-US`.
- **Full coverage**: titles, navigation, parameters, units, slider help, presets, 3D HUD, colourbar, chart axes, legends, diagnostics, warnings, modals, footer and reports come from dictionaries.
- **Language-neutral symbols**: `X/Y/Z`, `SO(3)`, `g`, `mg`, `Δt`, `ω` and similar notation remain universal.
- **Localized reports**: JSON field names stay canonical English; `description`, `summary`, `warnings.title`, `warnings.detail` and `severityLabel` use the selected language.

**中文**

- **单一事实来源**：`src/i18n/zh.ts` 定义所有键，并导出 `Dict` 类型。
- **编译期完整性**：`src/i18n/en.ts` 声明为 `Record<keyof Dict, string>`；漏翻、键名错误或多余键都会使 TypeScript 构建失败。
- **Provider**：`I18nProvider` 提供 `t(key, vars)`、`num(value, digits)`、`dateTime(date)`、`setLocale` 与 `toggleLocale`。
- **实时切换**：顶栏 `中文 / EN` 控件无需刷新页面即可更新所有 React 组件与 3D HUD。
- **记忆选择**：使用 `localStorage`，键为 `rpm-gravity-lab.locale`，默认中文。
- **数字与日期**：使用 `Intl.NumberFormat` / `Intl.DateTimeFormat`，中文为 `zh-CN`，英文为 `en-US`。
- **全量覆盖**：标题、导航、参数、单位、滑块说明、预设、3D HUD、色标、图表坐标轴、图例、诊断、警示、弹窗、页脚与报告均由字典提供。
- **语言中立符号**：`X/Y/Z`、`SO(3)`、`g`、`mg`、`Δt`、`ω` 等数学/物理符号保持通用。
- **报告本地化**：JSON 字段名始终为规范英文；`description`、`summary`、`warnings.title`、`warnings.detail` 与 `severityLabel` 使用当前语言。

---

<a id="presets"></a>
## 9. Presets / 预设场景

**English**

| Preset | Target | Key parameters | Purpose |
| --- | --- | --- | --- |
| Single-axis · Top CW 1/4 turn | Single | 90°, 1.5°/s, 60 s | Observe a 90° arc and a clear directional bias |
| Single-axis · Top CW 3/4 turn | Single | 270°, 4.5°/s, 60 s | Nearly a full turn while retaining residual gravity |
| Single-axis · Top CW 1 turn | Single | 360°, 6°/s, 60 s | Show a complete great-circle sweep |
| Dual-axis 1:1 closed loop | Dual | `ω₂/ω₁ = −1`, outer 60°/s, 60 s | Demonstrate rational-ratio closure, repetition and limited coverage |
| Dual-axis constant 1:√2 | Dual | `ω₂/ω₁ = √2`, outer 120°/s, 60 s | Demonstrate deterministic quasi-periodic coverage and residual convergence |
| Long-run 1800 s dense coverage | Single + Dual | 1800 s, Δt 0.02 s, outer 30°/s | Validate long-run performance, sample budget and dense coverage |
| High-speed centrifuge check | Single + Dual | 120 s, Δt 0.05 s, r = 80 mm, outer 240°/s, ratio 1.5 | Trigger centrifugal, sampling and resonance warnings |

The control panel no longer exposes preset cards. The table documents the strategy definitions still used by the Experiment Report; applying a preset is no longer an interactive control-panel action.

The Experiment Report additionally contains a literature-inspired reference matrix (slow/medium non-harmonic dual-axis and a 1:1 loop at `r = 0 / 35 mm`). These are report-only comparison rows, not preset cards; see Section 10.

**中文**

| 预设 | 作用范围 | 关键参数 | 用途 |
| --- | --- | --- | --- |
| 单轴 · 顶部顺时针 1/4 圈 | 单轴 | 90°、1.5°/s、60 s | 观察一段 90° 圆弧与明显的方向偏置 |
| 单轴 · 顶部顺时针 3/4 圈 | 单轴 | 270°、4.5°/s、60 s | 接近整圈但仍保留残余重力 |
| 单轴 · 顶部顺时针 1 圈 | 单轴 | 360°、6°/s、60 s | 展示完整大圆扫掠 |
| 双轴 1:1 闭环 | 双轴 | `ω₂/ω₁ = −1`、外轴 60°/s、60 s | 展示有理数速比的闭合、重复与有限覆盖 |
| 双轴恒速 1:√2 | 双轴 | `ω₂/ω₁ = √2`、外轴 120°/s、60 s | 展示确定性拟周期覆盖与残余重力收敛 |
| 长时 1800 s 密集覆盖 | 单轴 + 双轴 | 1800 s、Δt 0.02 s、外轴 30°/s | 验证长时性能、样本预算与密集覆盖 |
| 高转速离心检查 | 单轴 + 双轴 | 120 s、Δt 0.05 s、r = 80 mm、外轴 240°/s、速比 1.5 | 触发离心、采样与共振警示 |

控制面板不再显示预设卡片。下表记录实验报告仍使用的策略定义；预设不再作为控制面板的交互操作。

实验评估报告还包含文献启发参考矩阵（慢速/中速非谐波双轴与 1:1 闭环，`r = 0 / 35 mm`）。这些是报告专用对比行，不是预设卡片；见第 10 节。

---

<a id="reports"></a>
## 10. Experiment Report, Reports and Export / 实验评估报告、报告与导出

**English**

### 10.1 Experiment Report entry points

The top bar exposes a dedicated **Experiment Report** button; the same report can be opened from the analysis panel card. Opening the report pauses playback, then builds a deterministic control-strategy matrix without requiring manual preset playback.

The report contains three groups:

1. **Current custom setup** — the current single-axis and dual-axis configurations, highlighted and shown first.
2. **Built-in preset strategies** — all presets, including every single-axis sweep, 1:1 dual-axis loop, 1:√2 quasi-periodic case, 1800 s dense coverage and high-speed centrifuge check. Presets that target both modes produce one row per mode.
3. **Literature-inspired reference matrix** — slow and medium non-harmonic dual-axis strategies plus an equal-speed 1:1 loop, each at `r = 0 mm` and `r = 35 mm` (6 rows). These rows use fixed `T = 600 s`, `Δt = 0.02 s`, neighborhood `10°` and are independent comparative examples, not a reproduction of published hardware.

The matrix is built from the same `Float32` trajectory, `Float64` prefix sums, `360 × 180` spherical dwell grid and simulation functions used by the live diagnostics. Current and preset rows apply the same merge rules as the main UI; current rows reuse the exact current simulation objects. The full matrix contains 17 rows: 2 current, 9 preset and 6 literature-inspired.

### 10.2 Table columns and classification

Each row reports:

- strategy name and motion mode;
- outer `ω₁ (X)` and inner `ω₂ (Y)` in both `°/s` and `rad/s` (single-axis rows use the fixed `+Y` axis and show `—` for outer);
- signed speed ratio `γ = ω₂ / ω₁`, or the single-axis target angle;
- duration `T` and effective `Δt`;
- sample offset `r` in mm/cm;
- **ideal finite-window taSMG** as `‖(1/T)∫g_body dt‖₂` (trapezoidal) in g, mg and scientific notation;
- neighborhood coverage and peak/mean dwell ratio;
- active-spin centrifuge estimate in g/mg;
- a gravity-state screening class.

Classification thresholds:

| Class | Rule | Interpretation |
| --- | --- | --- |
| Microgravity-like | `taSMG < 0.01 g` and centrifuge `< 30 mg` | low vector-mean residual; must be checked against coverage |
| Hypogravity range | `0.01 ≤ taSMG < 0.4 g` and centrifuge `< 30 mg` | Moon ≈ 0.165 g, Mars ≈ 0.379 g reference range |
| High residual / Centrifuge risk | `taSMG ≥ 0.4 g` or centrifuge `≥ 30 mg` | review coverage, speed and offset |

The class is only a screening aid based on idealized taSMG and centrifugal level. It must be read together with neighborhood coverage: a very low taSMG on a narrow single-axis arc is not equivalent to broad 3D direction averaging.

### 10.3 Idealized experiment assumptions

- Constant angular speeds, ideal orthogonal axes and SO(3) rigid-body kinematics.
- No motor acceleration ramps, backlash, vibration, mounting error or structural compliance.
- No fluid shear, sample-internal dynamics, biological response or feedback control.
- taSMG is the trapezoidal finite-window vector mean `‖(1/T)∫g_body dt‖₂` over `[0,T]`, not an asymptotic limit or a biological dose. It is a gravity-only average at the rotation center; centrifugal/Coriolis/Euler accelerations at offset r are not included.
- The centrifuge value is an active-spin order-of-magnitude estimate; during a single-axis stationary hold the instantaneous value is zero.
- Current/preset rows use the current session duration, Δt, offset and neighborhood; presets override only their declared fields. Literature rows use the fixed reference values above.

The dual-frame geometry and trapezoidal vector averaging follow the **RPM Workbench / Wadhwa et al. (2026), *Sci Rep* 16, 10012** formulation. The cross-strategy comparison logic is inspired by **Yotov et al. (2022), *Inventions* 7, 85**; parameter values here are independent examples and do not represent the original apparatus or dataset.

### 10.4 Exports

The Experiment Report toolbar provides three one-click exports:

| Format | File base | Contents |
| --- | --- | --- |
| Markdown `.md` | `rpm-gravity-lab-experiment-report` | print-friendly assumptions, matrix, classification legend and selection guidance |
| CSV `.csv` | `rpm-gravity-lab-experiment-matrix` | UTF-8 BOM, canonical English headers, one row per strategy, ready for Excel/Python/Origin |
| JSON `.json` | `rpm-gravity-lab-experiment-report` | existing report structure plus an additive `experimentReport` matrix |

Example filenames:

```text
rpm-gravity-lab-experiment-report-zh-20261211-233534.json
rpm-gravity-lab-experiment-report-en-20261211-233538.md
rpm-gravity-lab-experiment-matrix-zh-20261211-233534.csv
```

The base JSON top-level fields are preserved; `experimentReport` is additive:

```json
{
  "schema": "rpm-gravity-lab/1.0",
  "generatedAt": "ISO-8601 UTC",
  "locale": "zh-CN | en-US",
  "playhead_s": 0,
  "experiment": {},
  "singleAxis": {},
  "dualAxis": {},
  "comparison": {},
  "warnings": [],
  "summary": [],
  "note": "",
  "experimentReport": {
    "schema": "rpm-gravity-lab-experiment-report/1.0",
    "assumptions": [],
    "reference": "",
    "baseline_note": "",
    "literature_note": "",
    "single_axis_note": "",
    "class_note": "",
    "footer": "",
    "classification_legend": [],
    "strategies": [],
    "recommendations": []
  }
}
```

Every strategy object includes canonical numeric fields (`taSMG_g`, `taSMG_mg`, coverage, peak/mean, centrifuge, angular speeds, Δt, T, r), a localized name and class label, source/preset identity and current-row marker. The web table, mobile cards, Markdown, CSV and JSON all consume the same `ExperimentReportData` rows; no export recomputes metrics independently.

### 10.5 Exactness verification

A full matrix audit built the current simulations plus fresh simulations for every preset merge and literature row:

- 17 rows total: 2 current, 9 preset, 6 literature;
- every row matched the corresponding fresh build exactly for taSMG, coverage, peak/mean, effective Δt and centrifuge;
- current rows matched the live simulation objects exactly;
- the report row for the Single Full strategy now gives coverage `17.3%`, peak/mean `2.04×`, and residual ≈0 (trapezoidal integration; the old `0.00017 g` was an endpoint double-count artifact);
- Markdown, CSV and JSON exports were parsed and all 17 strategy rows were present.

**中文**

### 10.1 实验评估报告入口

顶栏提供独立的 **实验报告** 按钮；右侧分析面板也提供同一入口。打开报告时会暂停播放，并确定性构建控制策略矩阵，不需要逐个手动播放预设。

报告分为三组：

1. **当前自定义配置** — 当前单轴与双轴配置，置顶并高亮显示。
2. **内置预设控制策略** — 全部预设，包括单轴各扫掠角、双轴 1:1 闭环、1:√2 拟周期、1800 s 长时密集覆盖与高转速离心检查。同时修改两种模式的预设会为每个模式各生成一行。
3. **文献启发参考矩阵** — 慢速与中速非谐波双轴、同速 1:1 闭环，分别在 `r = 0 mm` 与 `r = 35 mm` 下评估（6 行）。这些行固定 `T = 600 s`、`Δt = 0.02 s`、邻域 `10°`，是独立对比示例，不是对文献硬件的复现。

矩阵复用主界面同一套 `Float32` 轨迹、`Float64` 前缀和、`360 × 180` 球面停留网格与仿真函数。当前与预设行采用与主界面相同的参数合并规则；当前行直接复用当前仿真对象。完整矩阵共 17 行：2 行当前、9 行预设、6 行文献启发。

### 10.2 表格字段与重力状态分级

每行包含：

- 策略名称与运动模式；
- 外轴 `ω₁ (X)` 与内轴 `ω₂ (Y)` 的 `°/s` 和 `rad/s`（单轴行固定绕 `+Y` 轴，外轴显示 `—`）；
- 有符号速比 `γ = ω₂ / ω₁`，或单轴目标角；
- 仿真时长 `T` 与有效 `Δt`；
- 样本偏心距 `r`（mm / cm）；
- **有限窗口理想 taSMG**：`‖(1/T)∫g_body dt‖₂`（梯形积分），同时显示 g、mg 与科学计数法；
- 球面邻域覆盖率与峰均停留比；
- 转动阶段离心加速度估算（g / mg）；
- 重力状态筛选标签。

分级阈值：

| 标签 | 规则 | 解读 |
| --- | --- | --- |
| 类微重力 | `taSMG < 0.01 g` 且离心 `< 30 mg` | 低矢量平均残余；必须结合覆盖率判断 |
| 低重力区间 | `0.01 ≤ taSMG < 0.4 g` 且离心 `< 30 mg` | 月球 ≈ 0.165 g、火星 ≈ 0.379 g 参考区间 |
| 高残余 / 离心风险 | `taSMG ≥ 0.4 g` 或离心 `≥ 30 mg` | 需复核覆盖率、转速与偏心距 |

该分级仅用于实验前筛选，基于理想 taSMG 与离心水平，必须结合邻域覆盖率使用；单轴窄弧上的低 taSMG 不等于三维方向平均。

### 10.3 理想实验假设

- 恒定角速度、理想正交轴与 SO(3) 刚体运动学。
- 不含电机加减速斜坡、机械回差、振动、安装误差或结构柔度。
- 不含流体剪切、样品内部动力学、生物响应或反馈控制。
- taSMG 是 `[0,T]` 内重力方向矢量的梯形时间积分平均模长，不是渐近极限或生物剂量；它是旋转中心的纯重力平均，不含偏心距 r 处的离心/科里奥利/欧拉加速度。
- 离心值是转动阶段的量级估算；单轴静止保持阶段瞬时值为 0。
- 当前/预设行采用当前会话的时长、Δt、偏心距与邻域半径；预设只覆盖其声明字段。文献行使用上述固定参考值。

双框架坐标与梯形矢量平均遵循 **RPM Workbench / Wadhwa et al. (2026), *Sci Rep* 16, 10012** 的验证实现；横向对比逻辑参考 **Yotov et al. (2022), *Inventions* 7, 85**。这里的参数是独立示例，不代表原装置或原始数据。

### 10.4 导出

Experiment Report 工具栏提供三种一键导出：

| 格式 | 文件基础名 | 内容 |
| --- | --- | --- |
| Markdown `.md` | `rpm-gravity-lab-experiment-report` | 打印友好的假设、矩阵、分级图例与筛选建议 |
| CSV `.csv` | `rpm-gravity-lab-experiment-matrix` | UTF-8 BOM、规范英文表头、每策略一行，可直接导入 Excel/Python/Origin |
| JSON `.json` | `rpm-gravity-lab-experiment-report` | 保留既有报告结构并增量追加 `experimentReport` 矩阵 |

文件名示例：

```text
rpm-gravity-lab-experiment-report-zh-20261211-233534.json
rpm-gravity-lab-experiment-report-en-20261211-233538.md
rpm-gravity-lab-experiment-matrix-zh-20261211-233534.csv
```

基础 JSON 顶层字段保持不变，`experimentReport` 为增量字段：

```json
{
  "schema": "rpm-gravity-lab/1.0",
  "generatedAt": "ISO-8601 UTC",
  "locale": "zh-CN | en-US",
  "playhead_s": 0,
  "experiment": {},
  "singleAxis": {},
  "dualAxis": {},
  "comparison": {},
  "warnings": [],
  "summary": [],
  "note": "",
  "experimentReport": {
    "schema": "rpm-gravity-lab-experiment-report/1.0",
    "assumptions": [],
    "reference": "",
    "baseline_note": "",
    "literature_note": "",
    "single_axis_note": "",
    "class_note": "",
    "footer": "",
    "classification_legend": [],
    "strategies": [],
    "recommendations": []
  }
}
```

每个策略对象包含规范数值字段（`taSMG_g`、`taSMG_mg`、覆盖率、峰均比、离心、内外轴角速度、Δt、T、r）、当前语言名称与分级标签、来源/预设标识和当前行标记。网页表格、移动端卡片、Markdown、CSV 与 JSON 都消费同一组 `ExperimentReportData` 行，导出不会独立重算指标。

### 10.5 一致性验证

完整矩阵审计构建了当前仿真，并对每个预设合并结果与文献行重新构建独立仿真：

- 共 17 行：2 行当前、9 行预设、6 行文献；
- 每行的 taSMG、覆盖率、峰均比、有效 Δt 与离心均与对应独立构建完全一致；
- 当前行与当前仿真对象完全一致；
- 报告中的“单轴整圈”策略行覆盖率为 `17.3%`、峰均比 `2.04×`，残余重力现在约为 0（梯形积分；旧的 `0.00017 g` 是端点重复计权造成的数值假象）；
- Markdown、CSV 与 JSON 均通过解析，包含全部 17 行策略。

All exports are generated client-side through `Blob`; nothing is uploaded or stored remotely.

所有导出均在客户端通过 `Blob` 生成；没有上传或远程存储。

---

<a id="interaction"></a>
## 11. Interaction, Shortcuts and Accessibility / 交互、快捷键与可访问性

**English**

3D views:

- drag to orbit; scroll to zoom;
- six view presets: oblique, front, side, north `+Z`, south `−Z`, reset;
- per-sphere GVT PNG export (2400 × 2400, white or transparent);
- smooth camera transitions that stop when the user starts dragging.

Playback:

- play / pause; replay;
- draggable timeline;
- current seconds, single-axis accumulated turns, dual-axis outer/inner accumulated turns;
- custom playback speed 0.1×–1000×;
- layers: dwell heat, trajectory.

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| `R` | Replay |
| `1` | Compare |
| `2` | Single view |
| `3` | Dual view |

Shortcuts are ignored inside inputs, text areas, selects and editable content. Controls expose `aria-label`, `aria-pressed` and `aria-expanded`; severity is conveyed by text and icons as well as colour; `prefers-reduced-motion` is respected; WebGL initialization failure shows a localized error.

**中文**

3D 视角：

- 鼠标拖拽旋转；滚轮缩放；
- 六种视角：斜前侧、正前、侧视、北极 `+Z`、南极 `−Z`、重置；
- 每个球可导出 2400 × 2400 透明 GVT PNG；
- 相机平滑过渡，用户开始拖拽后停止自动过渡。

播放控制：

- 播放 / 暂停；重播；
- 可拖拽时间进度条；
- 当前秒数、单轴累计圈数、双轴外轴/内轴累计圈数；
- 0.1×–1000× 自定义倍速；
- 图层：停留热力、轨迹线、瞬时矢量箭头。

| 快捷键 | 作用 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `R` | 重播 |
| `1` | 并排对比 |
| `2` | 单轴放大 |
| `3` | 双轴放大 |

输入框、文本域、下拉框或可编辑区域内不会触发快捷键。控件提供 `aria-label`、`aria-pressed` 与 `aria-expanded`；严重程度不只依赖颜色，同时由文字和图标表达；尊重 `prefers-reduced-motion`；WebGL 初始化失败时显示本地化错误提示。

---

<a id="quality"></a>
## 12. Quality Verification / 质量验证

**English**

Performed checks:

- `npx tsc --noEmit`: pass.
- `npm run build`: Vite production build passes (the only warning is a non-blocking >500 kB Three.js chunk).
- Browser smoke tests: Chrome 159 headless at 1440 × 900 and 390 × 844, including the light theme, bilingual principles/coordinate guide, Figure Lab and the experiment report.
- Verified: live language switching, guide modal (principles + coordinates + idealized report boundary), six views, three stage modes, two layer toggles, timeline scrubbing, custom playback speed (0.1×–1000×), 6-decimal speed inputs, x:y ratio input, durations beyond 1800 s, white/transparent GVT PNG export, Figure Lab (taSMG linear/log, ideal 3-axis, arbitrary-range GVT, 1600–3200 px export, theory CSV export) and MD/CSV/JSON experiment-report export.
- Browser console: 0 runtime exceptions, 0 console errors, 0 missing-i18n warnings.
- Numerical audit: trapezoidal residual agrees with an independent trapezoidal recomputation to ~1e-10 g (Float32 trajectory quantization); full heat vs snapshot/incremental restore agrees to 0 max absolute difference on both default and 1800 s runs; end-of-run live diagnostics equal final statistics; hidden-mode heat/statistics continue advancing while the other sphere is expanded.
- 1800 s / 90,001-sample long run: precompute ~1.1 s; playback accepts 0.1×–1000× and reaches the end at 1000× in the headless test.
- Paper benchmark (Clary 2022 model conditions; `Excel 性能总表` rows CLA-03/04/07/08/11/12): simulated at the 3000 s / 6000 s report points gives 0.85×–1.33× of the reported model g for the first four, and up to 2.32× for CLA-12; the Clary 1:1 measured 0.485 g is within 3% of the ideal 0.5 g. Wadhwa/NGU/Pica reported values include off-center/total acceleration or non-ideal measured residuals and are not expected to equal this gravity-only ideal model.
- Experiment-report audit: all 17 rows matched fresh builds exactly for taSMG, coverage, peak/mean, effective Δt and centrifuge; 2 current + 9 preset + 6 literature rows; zero failures. The Single Full row now gives ≈0 residual after trapezoidal integration, removing the old endpoint artifact.
- Markdown, CSV (UTF-8 BOM, canonical English headers, 29 columns, 17 data rows) and extended JSON (17 strategies plus assumptions/reference/legend/recommendations) parsed successfully.
- Report layout: desktop table fits at 1440 px; at ≤1000 px the report switches to strategy cards. At 390 px, document width equals viewport width, with no horizontal page clipping.
- Report build time in the headless test environment: ~3.4 s for the full 17-row matrix when reusing the current simulation; the modal shows a loading state.

This repository does not yet include an automated test suite. Recommended additions: Playwright end-to-end tests, physics unit tests (SO(3) orthogonality, endpoints, residual gravity, heat normalization), performance benchmarks and CI with `npm ci && npm run build`.

**中文**

已执行的质量检查：

- `npx tsc --noEmit`：通过。
- `npm run build`：Vite 生产构建通过（仅有 Three.js 单 chunk 超过 500 kB 的非阻塞提示）。
- 浏览器冒烟测试：Chrome 159 headless，1440 × 900 与 390 × 844 视口，包含浅色主题、中英双语原理/坐标说明弹窗、图像工作台与实验评估报告。
- 已验证：中英实时切换、说明弹窗（原理 + 坐标 + 理想实验边界）、六种视角、三种舞台模式、图层开关、时间轴拖动、0.1×–1000× 自定义倍速、6 位小数速度输入、x:y 速比、超过 1800 s 的仿真、GVT PNG 导出、图像工作台（taSMG 线性/对数、理想三轴、任意时间段 GVT、1600–3200 px 导出）与 MD/CSV/JSON 实验报告导出。
- 浏览器控制台：0 个运行时异常、0 个 console error、0 个 i18n 缺失键警告。
- 数值一致性审计：梯形残余重力与独立梯形重算相差约 1e-10 g（Float32 轨迹量化）；默认与 1800 s 长时下，全量热力与快照/增量恢复的最大绝对差为 0；终点实时诊断与最终统计一致；单球放大时隐藏模式的热力与统计仍继续推进。
- 1800 s / 90,001 样本长时预构建约 1.1 s；播放支持 0.1×–1000×，1000× 在无头测试中可到达终点。
- 论文基准（Clary 2022 模型工况；`性能总表` CLA-03/04/07/08/11/12）：仿真在 3000 s / 6000 s 报告点对应值为论文 model g 的 0.85–1.33 倍，CLA-12 最大约 2.32 倍；Clary 1:1 实测 0.485 g 与理想 0.5 g 相差 3% 以内。Wadhwa、Nguyen、Pica 的报告值包含偏心/总加速度或实测非理想残余，不应期待与该纯重力理想模型逐位相等。
- 实验报告一致性审计：17 行全部与独立构建在 taSMG、覆盖率、峰均比、有效 Δt 和离心上完全一致（2 行当前 + 9 行预设 + 6 行文献），0 失败；“单轴整圈”行在梯形积分后残余重力约为 0，端点重复计权的旧假象已消除。
- Markdown、CSV（UTF-8 BOM、规范英文表头、29 列、17 行数据）与扩展 JSON（17 个策略及假设/参考/图例/建议）均通过解析。
- 报告布局：1440 px 桌面表格完整显示；≤1000 px 自动切换为策略卡片。390 px 下文档宽度等于视口宽度，无页面横向裁切。
- 无头测试环境下完整 17 行矩阵约 3.4 s（复用当前仿真）；弹窗提供加载状态。

当前仓库未包含自动化测试套件。建议补充 Playwright 端到端测试、物理单元测试（SO(3) 正交性、轨迹端点、残余重力、热力归一化）、性能基准，以及 `npm ci && npm run build` 的 CI。

---

<a id="deployment"></a>
## 13. Deployment / 部署

**English**

The project is a static SPA with no server routes, APIs or databases.

GitHub Pages for the project subpath `https://ddanielwang.github.io/rpm-gravity-lab/`:

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/rpm-gravity-lab/',
  plugins: [react()],
})
```

Then build and publish `dist/` to a `gh-pages` branch or through GitHub Actions. For a custom domain or root-path deployment, restore `base` to `'/'`.

Vercel / Netlify / Cloudflare Pages:

- Build command: `npm run build`
- Output directory: `dist`
- No environment variables or server functions are required.

Static file server:

```bash
npm run build
npx serve dist
```

There is no client-side routing, so no SPA fallback rewrite is required.

**中文**

本项目是纯静态 SPA，无服务端路由、API 或数据库。

部署到 GitHub Pages 项目子路径 `https://ddanielwang.github.io/rpm-gravity-lab/` 时：

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/rpm-gravity-lab/',
  plugins: [react()],
})
```

然后构建并将 `dist/` 发布到 `gh-pages` 分支，或通过 GitHub Actions 发布。使用自定义域名或根路径部署时，将 `base` 改回 `'/'`。

Vercel / Netlify / Cloudflare Pages：

- 构建命令：`npm run build`
- 输出目录：`dist`
- 无需环境变量或服务端函数。

静态文件服务器：

```bash
npm run build
npx serve dist
```

应用没有客户端路由，不需要额外的 SPA fallback 配置。

---

<a id="limitations"></a>
## 14. Known Limitations / 已知边界

**English**

- **Not a metrology instrument**: results support pre-experiment protocol comparison; they do not replace RPM calibration, accelerometer measurements or safety assessment.
- **Experiment report is idealized kinematic screening**: current/preset/literature rows share the deterministic simulation kernel, but excluded motor ramps, backlash, vibration, fluid shear, sample dynamics, biological response and feedback control can change real outcomes.
- **Literature-inspired rows are not a paper reproduction**: they use fixed `T = 600 s`, `Δt = 0.02 s`, neighborhood `10°` and `r = 0 / 35 mm`; parameter values are independent examples inspired by the comparison logic of Yotov et al. (2022), not their apparatus or dataset. Other published values may include off-center total acceleration, non-ideal motor motion or sensor processing; this app reports an ideal gravity-only vector average at the rotation center.
- **Classification is a screening label**: the microgravity/hypogravity/risk thresholds use only idealized taSMG and centrifugal level; coverage and mode must always be read alongside the class.
- **Directional-distribution model**: only the gravity-direction path in the sample frame is modeled; internal stress, fluids, bubbles and tissue response are outside scope.
- **Axis-convention dependence**: this build uses the Workbench/Wadhwa two-frame convention (outer X, inner Y, gravity-only residual at the COR). A paper using another axis assignment (for example Yotov outer Y/inner Z) is a different kinematic geometry; raw ω values are not directly interchangeable.
- **Centrifugal estimate is order-of-magnitude**: `r · ω_eff²` does not include full rigid-body cross terms, transients or structural compliance.
- **Hardware non-idealities excluded**: motor backlash, bearing friction, vibration, assembly error and frame deformation are not modeled.
- **Single-axis hold phase**: after reaching the target angle, the final attitude is held; stationary dwell counts toward heat and can produce a high-dwell endpoint.
- **Rational ratios**: simple ratios such as 1:1 close and repeat, limiting coverage. This is a physical/geometric result, not a defect.
- **Sampling dependence**: a large `Δt` can alias the path and heat; the UI warns, but final accuracy depends on user parameters.
- **Heat is neighborhood weight**: it is not a strict point density; interpret colour and values with the neighborhood angular radius.
- **Browser dependence**: WebGL 2 is required; mobile devices or software renderers may reduce frame rate.
- **No full persistence**: only the language choice is stored in `localStorage`; other state returns to defaults on refresh.
- **Chinese and English only** at present.
- **Long precompute**: an 1800 s run builds in about 1 s; longer runs or a smaller `Δt` are constrained by the 320,000-sample cap and may trigger an effective-step enlargement note.

**中文**

- **不是计量仪器**：结果用于实验前方案比较，不替代 RPM 校准、加速度计测量或安全评估。
- **实验报告是理想运动学筛选**：当前/预设/文献行共享确定性仿真内核，但未包含的电机斜坡、回差、振动、流体剪切、样品动力学、生物响应与反馈控制都可能改变真实结果。
- **文献启发行不是论文复现**：固定 `T = 600 s`、`Δt = 0.02 s`、邻域 `10°` 与 `r = 0 / 35 mm`；参数是受 Yotov et al. (2022) 对比逻辑启发的独立示例，不代表其装置或数据集。其他论文数值可能包含偏心处的总加速度、非理想电机运动或传感器处理；本程序报告的是旋转中心处的理想纯重力矢量平均。
- **分级只是筛选标签**：类微重力/低重力/风险阈值只使用理想 taSMG 与离心水平；必须同时阅读覆盖率与模式。
- **方向分布模型**：只建模重力方向在样本坐标系中的轨迹，不建模样品内部应力、流体、气泡或组织响应。
- **轴向约定依赖**：本版本采用 Workbench/Wadhwa 双框架约定（外轴 X、内轴 Y，旋转中心纯重力残余）。若论文采用另一套轴定义（例如 Yotov 的外轴 Y、内轴 Z），那属于不同运动学几何，原始 ω 数值不能直接互换。
- **离心为量级估算**：`r · ω_eff²` 不包含完整刚体动力学中的交叉项、瞬态与结构柔度。
- **不包含硬件非理想性**：电机回差、轴承摩擦、振动、装配误差、框架变形均未建模。
- **单轴保持阶段**：达到目标角后保持最终姿态，静止停留计入热力，可能出现高停留终点。
- **有理数速比**：1:1 等简单有理数速比会闭合重复，覆盖面积有限；这是物理与几何结果，不是缺陷。
- **采样依赖**：`Δt` 过大时轨迹与热力会出现混叠；界面会提示，但最终精度仍由用户参数决定。
- **热力为邻域权重**：不是严格点密度；颜色和数值应结合邻域角半径理解。
- **浏览器依赖**：需要 WebGL 2；移动设备或软件渲染环境可能降低帧率。
- **无完整持久化**：仅语言写入 `localStorage`，其他状态在刷新后恢复默认。
- **仅中英双语**：当前不包含其他语言。
- **长时预构建**：1800 s 预构建约 1 s；更长时长或更小 `Δt` 受 320,000 样本上限约束，并可能触发有效步长放大提示。

---

<a id="contributing"></a>
## 15. Contributing / 贡献

**English**

Issues and pull requests are welcome. Before submitting:

1. Run `npm run build` to verify type-checking and the production build.
2. When adding or changing UI copy, update both `src/i18n/zh.ts` and `src/i18n/en.ts`.
3. When changing physics, document the equations, boundary conditions and validation.
4. When changing performance-critical code, include before/after build time and playback frame-rate measurements.
5. Do not introduce random sampling without an explicit randomness description and a seed mechanism.

**中文**

欢迎通过 Issue 或 Pull Request 提交改进。提交前请：

1. 运行 `npm run build`，确保类型检查与生产构建通过；
2. 新增或修改 UI 文案时，同时更新 `src/i18n/zh.ts` 与 `src/i18n/en.ts`；
3. 修改物理模型时，说明公式、边界条件与验证方式；
4. 修改性能相关代码时，附上构建耗时与播放帧率的前后对比；
5. 不在代码中加入随机采样，除非同时提供明确的随机性说明与种子机制。

---

<a id="license"></a>
## 16. License / 许可

**English**

MIT License. Copyright © 2026 Duaner Daniel Wang / ddanielwang.

This project is released under the MIT License. See [LICENSE](LICENSE) for the full text.

**中文**

MIT License。版权归属于 Duaner Daniel Wang / ddanielwang，年份 2026。

本项目采用 MIT License 发布，完整文本见 [LICENSE](LICENSE)。

---

<a id="third-party"></a>
## 17. Third-Party Dependencies / 第三方依赖

**English**

The project relies on the following packages:

- [React](https://react.dev) — MIT
- [Three.js](https://threejs.org) — MIT
- [Vite](https://vite.dev) — MIT
- [TypeScript](https://www.typescriptlang.org) — Apache-2.0
- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) — MIT

See each package or repository for the complete license text.

**中文**

本项目依赖以下软件包：

- [React](https://react.dev) — MIT
- [Three.js](https://threejs.org) — MIT
- [Vite](https://vite.dev) — MIT
- [TypeScript](https://www.typescriptlang.org) — Apache-2.0
- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) — MIT

各依赖的完整许可文本见其 npm 包或官方仓库。

---

**Repository:** [https://github.com/ddanielwang/rpm-gravity-lab](https://github.com/ddanielwang/rpm-gravity-lab)  
**Issues:** [https://github.com/ddanielwang/rpm-gravity-lab/issues](https://github.com/ddanielwang/rpm-gravity-lab/issues)  
**License:** [MIT](LICENSE) · © 2026 Duaner Daniel Wang / ddanielwang
