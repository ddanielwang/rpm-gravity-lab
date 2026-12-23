# RPM Gravity Laboratory

**English:** RPM Gravity Laboratory is a bilingual, local-first platform for Random Positioning Machine (RPM) protocol design and inertial measurement. It contains four connected surfaces: a **Home** launcher, the **Design** pre-flight simulator, **Measurement** (live BLE / CSV replay / built-in Demo), and **Figures & Reports**. The online Vercel deployment is a static demo; the complete live-BLE, generic CSV-import and publication-figure pipeline runs locally with the included Python backend.

**中文：** RPM 重力实验平台是面向随机定位机（RPM）协议设计与惯性测量的中英双语本地优先平台。它包含四个相互连接的页面：**Home** 启动页、**Design** 实验前预演、**Measurement**（实时 BLE / CSV 回放 / 内置演示）以及 **Figures & Reports**。Vercel 线上部署是静态演示；完整的实时 BLE、通用 CSV 导入和发表图像流程使用随附的 Python 后端在本地运行。

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Three.js](https://img.shields.io/badge/Three.js-r187-000000?logo=three.js&logoColor=white)](https://threejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Repository:** [https://github.com/ddanielwang/rpm-gravity-lab](https://github.com/ddanielwang/rpm-gravity-lab)  
**Clone:** `git clone https://github.com/ddanielwang/rpm-gravity-lab.git`  
**Runtime:** static SPA on Vercel; Python 3.11+ + BLE local backend for live acquisition, CSV import and publication figures  
**License:** MIT © 2026 Duaner Daniel Wang / ddanielwang

| Unified Home | Measurement · Demo / live |
|:---:|:---:|
| ![Home](docs/measurement/screenshot-home-light.png) | ![Measurement](docs/measurement/screenshot-measurement-light.png) |

| Design pre-flight | Figures & Reports |
|:---:|:---:|
| ![Design](docs/preview-en.png) | ![Figures & Reports](docs/measurement/screenshot-studio-light.png) |

| Measurement range analysis | Studio range metrics |
|:---:|:---:|
| ![Measurement range](docs/measurement/screenshot-range-measurement.png) | ![Studio range](docs/measurement/screenshot-range-studio.png) |

---

## Contents / 目录

1. [Platform overview / 平台概览](#platform)
2. [Online Vercel demo vs local full app / 线上演示与本地完整版](#modes)
3. [Quick start / 快速开始](#quick-start)
4. [Measurement / 测量](#measurement)
5. [Figures & Reports / 图表与报告](#studio)
6. [Design / 实验前预演](#design)
7. [CSV compatibility and column mapping / CSV 兼容与列映射](#csv)
8. [Demo data / 演示数据](#demo)
9. [Repository layout / 仓库结构](#layout)
10. [Vercel deployment / Vercel 部署](#vercel)
11. [Verification / 验证](#verification)
12. [Limitations / 已知边界](#limitations)
13. [License and credits / 许可与致谢](#license)

---

<a id="platform"></a>
## 1. Platform overview / 平台概览

**English**

| Route | Module | What it does |
| --- | --- | --- |
| `/` | Home | Unified entry point; links to Design and Measurement |
| `/design/` | Design (Preflight) | SO(3) single/dual-axis RPM simulation, dwell heat, residual convergence, warnings, strategy report, Figure Lab and theory CSV export |
| `/measure/` | Measurement | Live BLE for the compatible im600, CSV replay, built-in Demo, cumulative taSMG, GVT sphere, spatial view, residual-gravity engine and selectable-range metrics |
| `/measure/studio.html` | Figures & Reports | Custom-range taSMG, 3-axis, GVT, theory overlays, range metrics, standalone exports and report packages |

All four surfaces use the same light, text-first visual language. The Design source is a React/Three.js SPA. Measurement and Figures & Reports use vanilla browser code with a Python stdlib + BLE server; no npm/CDN dependency is required by those pages.

**中文**

| 路径 | 模块 | 功能 |
| --- | --- | --- |
| `/` | Home | 统一入口，链接 Design 与 Measurement |
| `/design/` | Design（预演） | SO(3) 单轴/双轴 RPM 仿真、停留热力、残余重力收敛、风险提示、策略报告、图像工作台与理论 CSV 导出 |
| `/measure/` | Measurement | 兼容 im600 的实时 BLE、CSV 回放、内置演示、累积 taSMG、GVT 球体、空间视图、残余重力引擎与可选时间段指标 |
| `/measure/studio.html` | Figures & Reports | 自定义时间段 taSMG、三轴、GVT、理论叠加、区间指标、单独导出与报告包 |

四个页面使用统一的浅色、文字优先视觉语言。Design 是 React/Three.js 单页应用；Measurement 与 Figures & Reports 使用原生浏览器代码和 Python 标准库 + BLE 服务器；这两个页面不依赖 npm/CDN。

---

<a id="modes"></a>
## 2. Online Vercel demo vs local full app / 线上演示与本地完整版

**English**

The repository supports two build targets:

- **Static site (`npm run build:site`)** — the target deployed by Vercel. It contains Home, Design, Measurement and Figures & Reports. There is no Python backend on Vercel, so Measurement starts automatically in **Demo** with a recorded RPM segment, and Figures & Reports opens a static demo preview with pre-generated figures, range metrics and a report package. Live BLE, CSV replay/import, theory uploads, custom publication figures and report generation are intentionally disabled online with clear messages.
- **Local full site (`npm run build:local`)** — builds Design into `measurement/web/design/` and then runs the included Python server. This keeps the complete localhost functionality: im600 BLE, CSV replay and generic CSV import, custom ranges, Matplotlib figures and ZIP reports.

The static site detects the absence of `/api/health` and switches to Demo automatically. A visible banner explains which features require the local backend. There are no fake API calls or unhandled errors in the online demo.

**中文**

本仓库支持两种构建目标：

- **静态站点（`npm run build:site`）** — Vercel 使用此目标。包含 Home、Design、Measurement 与 Figures & Reports。Vercel 不运行 Python 后端，因此 Measurement 会自动进入**演示**模式并播放一段已录制的 RPM 数据；Figures & Reports 会打开静态演示预览，提供预生成的图像、区间指标和报告包。实时 BLE、CSV 回放/导入、理论上传、自定义发表图像及报告生成在线上会被明确禁用并提示原因。
- **本地完整站点（`npm run build:local`）** — 将 Design 构建到 `measurement/web/design/`，然后运行随附的 Python 服务器。localhost 的完整功能保持不变：im600 BLE、CSV 回放与通用 CSV 导入、自定义时间段、Matplotlib 图像与 ZIP 报告。

静态站点会检测 `/api/health` 是否存在并自动切换到演示模式；页面顶部会提示哪些功能需要本地后端。线上演示不会产生虚假 API 调用或未处理错误。

---

<a id="quick-start"></a>
## 3. Quick start / 快速开始

**English**

Prerequisites: Node.js 22 (Vite 8), npm, Python 3.11+, and optionally the compatible im600 BLE sensor.

**Local full app**

```bash
git clone https://github.com/ddanielwang/rpm-gravity-lab.git
cd rpm-gravity-lab
npm install
npm run build:local                 # optional; builds Design into measurement/web/design

cd measurement
python -m venv .venv && source .venv/bin/activate
python -m pip install -r requirements.txt
python -m trajviz.server --rate 100 --report-tag 0x0FFF --port 8765
```

Open <http://127.0.0.1:8765/>. Use `--no-ble` for replay, CSV import, Demo and figures without a sensor. The server can also be started before `build:local`; Measurement still works, while `/design/` becomes available after the build.

**Static site build (what Vercel uses)**

```bash
npm install
npm run build:site
npx serve dist-site
```

The output is `dist-site/`: `index.html` (Home), `design/`, `measure/` and `measure/studio.html`. The online copy is a static demo and needs no Python runtime.

**中文**

运行环境：Node.js 22（Vite 8）、npm、Python 3.11+，以及可选的兼容 im600 BLE 传感器。

**本地完整应用**

```bash
git clone https://github.com/ddanielwang/rpm-gravity-lab.git
cd rpm-gravity-lab
npm install
npm run build:local                 # 可选：将 Design 构建到 measurement/web/design

cd measurement
python -m venv .venv && source .venv/bin/activate
python -m pip install -r requirements.txt
python -m trajviz.server --rate 100 --report-tag 0x0FFF --port 8765
```

打开 <http://127.0.0.1:8765/>。没有传感器时使用 `--no-ble` 进行回放、CSV 导入、演示和图像生成。也可以在 `build:local` 之前启动服务器；Measurement 仍可工作，`/design/` 会在构建后可用。

**静态站点构建（Vercel 使用）**

```bash
npm install
npm run build:site
npx serve dist-site
```

输出为 `dist-site/`：`index.html`（Home）、`design/`、`measure/` 与 `measure/studio.html`。线上版本是静态演示，不需要 Python 运行时。

---

<a id="measurement"></a>
## 4. Measurement / 测量

**English**

The Measurement page selects **Live**, **Replay**, or **Demo** and supports **Spatial** and **RPM** views.

- **Demo** — a built-in 20 s recorded RPM segment loops automatically. It uses the real pipeline’s precomputed frames and snapshots, so the trajectory, taSMG, telemetry, residual-gravity engine and RPM sphere move without BLE or a local backend. The demo is available locally too.
- **Live BLE** — only the compatible im600-V3.13 firmware/hardware is supported. This is not a generic third-party BLE driver. If BLE is unavailable, the page says so and offers Replay when sessions exist or Demo. Other sensors should use the local CSV import path.
- **Replay** — the progress bar is draggable. Seeking re-prerolls the pipeline to preserve cumulative metrics; speed is a free numeric field (0.1–10×) and speed changes keep the current position.
- **Telemetry window** — the Window control is a custom numeric input, default 60 s (white field, black text), replacing the old 10/30/60 s buttons.
- **Spatial view** — includes the square world-axis gizmo with a light gray background.
- **RPM view** — body-fixed specific-force sphere with red GVT trail, dwell heat, optional white/transparent background, residual-gravity engine, coverage, gyro statistics and quality panel. Current-vector highlight, residual arrow and sensor ball are removed; residual values remain numeric.
- **Range analysis** — directly under the Residual gravity engine, select Start/End, use Full session / Last 10 min / Last 10 s, and compute the same RpmEngine metrics for that interval, its final 10 s window and its end instant. Export metrics as CSV or JSON. This is available for local replay/imported sessions.
- **Recording** — canonical CSV writing through the File System Access API, with download fallback. Import uses real upload bytes and server stages; no fake percentage.
- **Import CSV** — local-only. Generic column mapping is the intended external-sensor path (see [CSV compatibility](#csv)). Online, the button explains that the local backend is required and Demo remains available.

**中文**

Measurement 页面选择 **Live**、**Replay** 或 **Demo**，并支持 **Spatial** 与 **RPM** 视图。

- **Demo（演示）** — 内置 20 s 已录制 RPM 片段自动循环播放。它使用真实管线预计算的帧与快照，因此轨迹、taSMG、遥测、残余重力引擎和 RPM 球体无需 BLE 或本地后端即可动态显示；本地也可使用演示。
- **Live BLE（实时）** — 仅支持兼容的 im600-V3.13 固件/硬件，不是通用第三方 BLE 驱动。BLE 不可用时会明确提示，并在有会话时提供回放或演示；其他传感器请使用本地 CSV 导入。
- **Replay（回放）** — 进度条可拖动；跳转会预跑流水线以保留累计指标。倍速为自由数值输入框（0.1–10×），改变倍速时保留当前位置。
- **Telemetry 窗口** — Window 改为自定义数值输入框，默认 60 s（白底黑字），取代原来的 10/30/60 s 按钮。
- **Spatial 视图** — 包含方形、浅灰色底的世界坐标轴方向指示器。
- **RPM 视图** — 机体系比力球，带红色 GVT 轨迹、停留热力、可选白色/透明背景、残余重力引擎、覆盖率、角速度统计与质量面板。当前矢量高亮、残余箭头与传感器小球已移除；残余重力保留数值显示。
- **Range analysis（区间分析）** — 位于残余重力引擎正下方，可选择 Start/End，使用 Full session / Last 10 min / Last 10 s，用同一 RpmEngine 计算该区间、其末尾 10 s 窗口及末端瞬时值；可导出 CSV/JSON。此功能适用于本地回放/导入会话。
- **Recording（记录）** — 通过 File System Access API 写入规范 CSV，不支持时回退下载。导入使用真实上传字节与服务端阶段，不伪造百分比。
- **Import CSV（导入）** — 仅限本地。通用列映射是外部传感器的主要接入方式（见 [CSV 兼容](#csv)）。在线上，按钮会提示需要本地后端并保留演示模式。

---

<a id="studio"></a>
## 5. Figures & Reports / 图表与报告

**English**

`/measure/studio.html` is the offline figure and report workbench.

- Full local mode: select any recorded/imported session, custom Start/End, cumulative origin, units and limits; render cumulative taSMG (linear/log), 3-axis acceleration/gyro, and GVT; overlay a theory CSV; choose Measurement/Theory/Both; select white/transparent background; toggle GVT start/end markers; export standalone PNG/SVG/PDF images and a ZIP report containing four figures, `summary.csv`, `summary.json`, `range-metrics.csv`, `range-metrics.json`, `report.md` and `report.html`.
- The same RpmEngine metrics as Measurement can be refreshed independently and exported as CSV or JSON. The report package includes the selected-range engine metrics.
- Online static mode: the page detects the missing backend and shows a static demo with pre-generated figures, the range-metrics panel and downloadable demo assets. Custom ranges, CSV imports, theory uploads and report generation are disabled with an explicit banner and status.
- Imported sessions can still trigger the automatic figure + report + metrics flow when the local backend is running.

**中文**

`/measure/studio.html` 是离线图像与报告工作台。

- 本地完整模式：选择任意已记录/导入会话、自定义 Start/End、累积起点、单位与范围；渲染累积 taSMG（线性/对数）、三轴加速度/角速度和 GVT；叠加理论 CSV；选择实测/理论/两者；选择白色或透明背景；切换 GVT 起止端点；导出单独 PNG/SVG/PDF 图像和 ZIP 报告包，内含四张图、`summary.csv`、`summary.json`、`range-metrics.csv`、`range-metrics.json`、`report.md` 与 `report.html`。
- 与 Measurement 相同的 RpmEngine 指标可独立刷新，并导出 CSV 或 JSON；报告包包含所选时间段的引擎指标。
- 线上静态模式：页面检测到缺少后端后显示静态演示，含预生成图像、区间指标面板和可下载的演示资源。自定义时间段、CSV 导入、理论上传和报告生成会被明确禁用并提示。
- 本地后端运行时，导入会话仍可自动触发图像、报告与指标的生成流程。

---

<a id="design"></a>
## 6. Design / 实验前预演

**English**

The Design module is the browser-only SO(3) RPM pre-flight simulator. Its complete source, physics, presets, report, accessibility and Figure Lab documentation is in **[DESIGN.md](DESIGN.md)**. Recent additions and checks relevant to this platform:

- Text-only brand; numeric controls replace sliders; only two sphere-layer toggles (heat and red GVT trajectory).
- GVT sphere background is selectable white or transparent; current-vector/marker glow removed.
- Figure Lab exports ideal theory CSV for reuse in Figures & Reports.
- **Tail-cycle residual mean** under the Live diagnostics METRIC table: averages |ḡ(t)| over the last complete rotation/common period inside the final 10% of the run. If one period exceeds 10% (or a dual schedule has no common period), it shows `Phase-sensitive` instead of a value.
- The exact-zero residual at integer-turn boundaries was verified as mathematical full-period cancellation, not truncation, out-of-range indexing or division by zero. `recordResidual` uses a valid prefix sum and a positive interval count; the endpoint value can cancel to ~1e-17 g. The tail-cycle mean is the requested endpoint-robust companion metric; existing residual metrics, curves and exports are unchanged.
- All `i` info buttons now use a light hover card with dark text; the “parameters changed, recomputing…” pill is light; a faint divider separates the dual-axis summary from Reset.

**中文**

Design 模块是纯浏览器的 SO(3) RPM 实验前预演器。完整源码、物理、预设、报告、可访问性与图像工作台文档见 **[DESIGN.md](DESIGN.md)**。与本平台相关的近期补充与检查：

- 品牌仅保留文字；参数控制台以数值输入替代滑杆；球面仅保留热力与红色 GVT 轨迹两个图层开关。
- GVT 球体背景可选白色或透明；已移除当前矢量高亮与标记光晕。
- Figure Lab 可导出理想理论 CSV，供 Figures & Reports 复用。
- **尾段周期残余均值** 位于 Live diagnostics METRIC 表格下方：对总时长最后 10% 内最后一个完整旋转/共同周期的 |ḡ(t)| 求均值。若一个周期超过 10%（或双轴没有共同周期），则显示 `Phase-sensitive` 而不显示数值。
- 整数圈边界上残余重力显示为 0 已确认是数学上的整周期抵消，不是截断、越界索引或除零。`recordResidual` 使用有效前缀和与正区间数；端点值可抵消至约 1e-17 g。尾段周期均值是所需的抗端点指标；原有残余指标、曲线与导出未改动。
- 所有 `i` 信息按钮改为浅色悬停卡片 + 深色文字；“parameters changed, recomputing…” 提示改为浅色；双轴摘要与 Reset 之间增加一条很淡的分隔线。

---

<a id="csv"></a>
## 7. CSV compatibility and column mapping / CSV 兼容与列映射

**English**

Generic CSV import with column mapping is the recommended way to use non-im600 sensors. It runs in the local Python backend. The online static site cannot import CSVs; it explains this and keeps the Demo available.

The canonical schema is the imu_ble logger schema (`AX/AY/AZ`, `gX/gY/gZ`, `t_mono_s`, `ctl_hex`, `q_w..q_z`, …). The importer maps common external names and preserves the original columns:

| Canonical field | Accepted examples |
| --- | --- |
| `t_mono_s` | `sensor_elapsed_s`, `time_s`, `t_s`, `host_elapsed_ns / 1e9`, `sensor_ms / 1000` |
| `AX/AY/AZ` | `AX_m_s2`, `accel_x`, `AX_g` (converted), `AX_raw` (scaled) |
| `aX/aY/aZ` | `aX_m_s2`, raw linear acceleration |
| `gX/gY/gZ` | `gyro_x`, `GX_raw` (scaled) |
| `q_w..q_z` | `quat_w_raw` etc. (scaled) |
| `ctl_hex` | `ctl`, `control`; inferred from a valid `decode_status` or present sensor blocks |
| `frame_idx` | `packet_index` |
| `host_iso` | `host_utc` |

External users should not expect arbitrary BLE sensors to connect to Live BLE. The compatible live device is the im600-V3.13; otherwise use CSV locally or the built-in Demo.

**中文**

通用 CSV 导入与列映射是使用非 im600 传感器的推荐方式，运行于本地 Python 后端。线上静态站点无法导入 CSV；页面会说明原因并保留演示模式。

规范表结构为 imu_ble 记录格式（`AX/AY/AZ`、`gX/gY/gZ`、`t_mono_s`、`ctl_hex`、`q_w..q_z` 等）。导入器映射常见外部列名并保留原始列：

| 规范字段 | 可识别示例 |
| --- | --- |
| `t_mono_s` | `sensor_elapsed_s`、`time_s`、`t_s`、`host_elapsed_ns / 1e9`、`sensor_ms / 1000` |
| `AX/AY/AZ` | `AX_m_s2`、`accel_x`、`AX_g`（换算）、`AX_raw`（缩放） |
| `aX/aY/aZ` | `aX_m_s2`、原始线性加速度 |
| `gX/gY/gZ` | `gyro_x`、`GX_raw`（缩放） |
| `q_w..q_z` | `quat_w_raw` 等（缩放） |
| `ctl_hex` | `ctl`、`control`；也可由有效 `decode_status` 或传感器块推断 |
| `frame_idx` | `packet_index` |
| `host_iso` | `host_utc` |

不应期望任意 BLE 传感器都能连接 Live BLE。兼容的实时设备是 im600-V3.13；其他传感器请在本地使用 CSV，或使用内置演示。

---

<a id="demo"></a>
## 8. Demo data / 演示数据

**English**

- Measurement Demo is a 20 s excerpt from a recorded RPM rotation run. Frames, pipeline snapshots, quality counters, residual metrics and GVT data were generated by the real Python pipeline and stored in `measurement/web/measure/demo-data.js`. The browser plays them at their original relative timing and loops; no physics is reimplemented in JavaScript.
- The auto-selection rule is: fetch `/api/health`; if there is no JSON health response, no BLE/backend is available and Demo starts automatically. Otherwise the local full app starts in its normal Live/Replay workflow. Demo is always available from the source selector.
- Figures & Reports static demo uses pre-generated images, `metrics.json` and `report.zip` under `measurement/web/measure/demo/`. It is a preview of the local full workbench, not a replacement for its custom-range computation.
- The static demo banner and source labels make the local-only features explicit: Live BLE hardware compatibility, CSV import/replay, theory uploads, custom publication figures and report generation.

**中文**

- Measurement 演示是已录制 RPM 旋转运行的一段 20 s 节选。帧、管线快照、质量计数、残余指标与 GVT 数据均由真实 Python 管线生成，存于 `measurement/web/measure/demo-data.js`；浏览器按原始相对时间播放并循环，没有在 JavaScript 中重写物理。
- 自动选择规则：请求 `/api/health`；若没有 JSON 健康响应，则没有 BLE/后端，自动进入演示。否则本地完整应用按正常 Live/Replay 流程启动。也可随时从来源选择器手动进入演示。
- Figures & Reports 静态演示使用 `measurement/web/measure/demo/` 下的预生成图像、`metrics.json` 与 `report.zip`。它只是本地完整工作台的预览，不替代自定义时间段计算。
- 静态演示横幅与来源标签明确标出仅限本地的功能：实时 BLE 硬件兼容性、CSV 导入/回放、理论上载、自定义发表图像与报告生成。

---

<a id="layout"></a>
## 9. Repository layout / 仓库结构

**English**

```text
rpm-gravity-lab/
├── src/                     Design SPA source (React + Three.js + TypeScript)
├── docs/                    Design screenshots and measurement screenshots
├── measurement/
│   ├── web/                 Home, Measurement and Figures & Reports static pages
│   │   └── measure/         app.js, scene.js, charts, studio, demo-data.js, demo/
│   ├── trajviz/             Python backend: BLE, replay, pipeline, RpmEngine, studio
│   ├── tests/
│   └── requirements.txt
├── scripts/
│   ├── build-site.mjs       Whole-site static build for Vercel
│   └── build-local.mjs      Build Design into measurement/web/design for localhost
├── DESIGN.md                Detailed Design reference
├── vercel.json              Vercel buildCommand + outputDirectory
└── README.md
```

The root Vite app is the Design module. The Measurement server serves `measurement/web/` and its own `rpm_logs/` when run locally. `dist-site/` and `measurement/web/design/` are generated and ignored by Git.

**中文**

```text
rpm-gravity-lab/
├── src/                     Design 单页应用源码（React + Three.js + TypeScript）
├── docs/                    Design 截图与 Measurement 截图
├── measurement/
│   ├── web/                 Home、Measurement 与 Figures & Reports 静态页面
│   │   └── measure/         app.js、scene.js、图表、studio、demo-data.js、demo/
│   ├── trajviz/             Python 后端：BLE、回放、管线、RpmEngine、studio
│   ├── tests/
│   └── requirements.txt
├── scripts/
│   ├── build-site.mjs       Vercel 整站静态构建
│   └── build-local.mjs      将 Design 构建到 measurement/web/design 供本地使用
├── DESIGN.md                Design 详细参考
├── vercel.json              Vercel buildCommand 与 outputDirectory
└── README.md
```

根目录 Vite 应用是 Design 模块。Measurement 服务器在本地运行时提供 `measurement/web/` 及自己的 `rpm_logs/`。`dist-site/` 与 `measurement/web/design/` 是生成物，由 Git 忽略。

---

<a id="vercel"></a>
## 10. Vercel deployment / Vercel 部署

**English**

1. Create/import the GitHub repository `ddanielwang/rpm-gravity-lab` in Vercel.
2. Framework preset: **Other** (no framework). `vercel.json` already sets:
   - **Build Command:** `npm run build:site`
   - **Output Directory:** `dist-site`
3. Deploy. Vercel serves Home at `/`, Design at `/design/`, Measurement at `/measure/` and Figures & Reports at `/measure/studio.html`.
4. No environment variables or Python runtime are needed for the static demo. Vercel does not run the BLE/replay/import/Matplotlib backend; those stay local. The static site clearly labels that boundary.

Recommended Node version: Node 22 (`.nvmrc`).

Do not add SPA rewrites for `/api/*`; the Demo auto-detection relies on `/api/health` being absent. Unknown static routes should remain 404 rather than returning the Home HTML.

**中文**

1. 在 Vercel 中创建或导入 GitHub 仓库 `ddanielwang/rpm-gravity-lab`。
2. 框架预设选择 **Other**（无框架）。`vercel.json` 已设置：
   - **Build Command：** `npm run build:site`
   - **Output Directory：** `dist-site`
3. 部署后 Vercel 在 `/` 提供 Home、`/design/` 提供 Design、`/measure/` 提供 Measurement、`/measure/studio.html` 提供 Figures & Reports。
4. 静态演示不需要环境变量或 Python 运行时。Vercel 不运行 BLE/回放/导入/Matplotlib 后端，这些功能保留在本地；静态站点会明确标出边界。

推荐 Node 版本：Node 22（`.nvmrc`）。

不要为 `/api/*` 添加 SPA 重写；演示模式的自动检测依赖 `/api/health` 不存在。未知静态路由应保持 404，而不是返回 Home HTML。

---

<a id="verification"></a>
## 11. Verification / 验证

**English**

- Python unit tests: 23 passing (`python -m unittest discover -s tests`).
- Measurement self-test: PASS.
- Design: `npx tsc --noEmit` and `npm run build` pass.
- Static whole-site build: `npm run build:site` passes; `dist-site` contains Home, Design, Measurement and Figures & Reports.
- Headless browser (Chrome 159):
  - Home, Design, Measurement and Figures & Reports load from the static site with no console errors;
  - Measurement automatically enters Demo without `/api/health`; frames advance and the demo loops; Live/Replay click attempts show the local-backend/hardware message;
  - Figures & Reports static demo loads images, metrics and downloads;
  - Range analysis, replay seeking and numeric speed/window inputs were exercised on a local backend;
  - Preflight tail-cycle metric, light tooltips, light recompute pill and sidebar divider were checked;
  - Design lab links remain visible under `/design/` even without `/api/health`.

**中文**

- Python 单元测试：23 项通过（`python -m unittest discover -s tests`）。
- Measurement 自检：PASS。
- Design：`npx tsc --noEmit` 与 `npm run build` 通过。
- 整站静态构建：`npm run build:site` 通过；`dist-site` 包含 Home、Design、Measurement 与 Figures & Reports。
- 无头浏览器（Chrome 159）：
  - 静态站点中的 Home、Design、Measurement 与 Figures & Reports 均加载成功，控制台无错误；
  - 缺少 `/api/health` 时 Measurement 自动进入演示，帧持续推进并循环；点击 Live/Replay 会显示本地后端/硬件说明；
  - Figures & Reports 静态演示可加载图像、指标并下载资源；
  - 区间分析、回放跳转与数值窗口/倍速输入已在本地后端验证；
  - Preflight 尾段周期指标、浅色信息提示、浅色 recompute 提示与边栏分隔线已检查；
  - 即使没有 `/api/health`，`/design/` 下的实验室导航链接仍显示。

---

<a id="limitations"></a>
## 12. Limitations / 已知边界

**English**

- The online Vercel deployment is a static demo. It cannot run BLE, Python replay, CSV import, theory upload, custom Matplotlib figures or report generation.
- Live BLE supports only the compatible im600-V3.13 hardware/firmware. Other sensors must use CSV import locally. The browser does not claim generic BLE interoperability.
- Online Figures & Reports is preview-only: figure types are pre-rendered and range controls are disabled. Use the local full app for arbitrary ranges and exports.
- No external positioning; inertial trajectories are relative. Yaw/vertical error accumulates without a magnetometer or barometer.
- The built-in demo uses real recorded data, not live hardware. It is not a calibration reference.
- Design is a pre-flight approximation for gravity-direction distribution; it is not a metrology calibration or a safety controller.

**中文**

- Vercel 线上部署是静态演示，不能运行 BLE、Python 回放、CSV 导入、理论 CSV 上传、自定义 Matplotlib 图像或报告生成。
- Live BLE 仅支持兼容的 im600-V3.13 硬件/固件。其他传感器必须在本地使用 CSV 导入；浏览器不宣称通用 BLE 互操作。
- 线上 Figures & Reports 仅为预览：图像类型为预渲染，范围控制禁用。任意时间段与导出请使用本地完整应用。
- 无外部定位；惯性轨迹为相对轨迹。没有磁力计或气压计时，偏航与垂直误差会累积。
- 内置演示使用真实录制数据而非实时硬件，不是标定基准。
- Design 是重力方向分布的实验前近似，不是计量校准或安全控制器。

---

<a id="license"></a>
## 13. License and credits / 许可与致谢

**English**

MIT © 2026 Duaner Daniel Wang / ddanielwang. See [LICENSE](LICENSE). Measurement uses vendored Three.js (MIT, see `measurement/web/measure/vendor/LICENSE-three.txt`); Design uses React, React DOM and Three.js under their respective licenses. No analytics, accounts or external APIs are used by the local site.

**中文**

MIT © 2026 Duaner Daniel Wang / ddanielwang，详见 [LICENSE](LICENSE)。Measurement 使用随仓库附带的 Three.js（MIT，见 `measurement/web/measure/vendor/LICENSE-three.txt`）；Design 使用 React、React DOM 与 Three.js，遵循各自许可。本地站点不使用分析脚本、账号或外部 API。

---

### Detailed Design reference / Design 详细参考

For the complete Design physics, state model, preset tables, report schema, accessibility, benchmarks and original figures, see **[DESIGN.md](DESIGN.md)**.

完整的 Design 物理、状态模型、预设表、报告结构、可访问性、性能基准与原始图表见 **[DESIGN.md](DESIGN.md)**。
