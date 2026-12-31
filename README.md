# RPM Gravity Laboratory

**Design the motion. Measure what gravity does. Publish the evidence.**

RPM Gravity Laboratory is a local-first, bilingual workspace for Random Positioning Machine (RPM) experiments and clinostat-style microgravity simulation. It closes the loop from single- and dual-axis protocol design in [RPM Preflight](https://rpm-gravity-lab.vercel.app/design/) to BLE/CSV measurement and diagnostics in [Inertia Measurement](https://rpm-gravity-lab.vercel.app/measure/) to publication-ready figures and report packages in [Figures & Report](https://rpm-gravity-lab.vercel.app/figures/).

<!-- DEMO_GIF_HERE -->
<!-- ONLINE_DEMO_URL: https://rpm-gravity-lab.vercel.app/ -->
**Live demo:** [Open the online app](https://rpm-gravity-lab.vercel.app/) · [Inertia Measurement](https://rpm-gravity-lab.vercel.app/measure/) starts in Demo without a sensor.

**中文：** RPM 重力实验平台是面向随机定位机（RPM）与回转器式微重力模拟实验的本地优先双语工作区。它提供从单轴/双轴协议设计（[RPM 实验前预演](https://rpm-gravity-lab.vercel.app/design/)）、BLE / CSV 测量与诊断（[惯性测量](https://rpm-gravity-lab.vercel.app/measure/)）到可发表图像与报告包（[图表与报告](https://rpm-gravity-lab.vercel.app/figures/)）的完整闭环。

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Three.js](https://img.shields.io/badge/Three.js-r187-000000?logo=three.js&logoColor=white)](https://threejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-online-0071e3?logo=vercel&logoColor=white)](https://rpm-gravity-lab.vercel.app/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Repository:** [https://github.com/ddanielwang/rpm-gravity-lab](https://github.com/ddanielwang/rpm-gravity-lab)  
**Clone:** `git clone https://github.com/ddanielwang/rpm-gravity-lab.git`  
**Cite:** [CITATION.cff](CITATION.cff)  
**Runtime:** static SPA + a serverless Python endpoint for online Figures & Report on Vercel; Python 3.11+ + BLE local backend for live acquisition and full Inertia Measurement replay/import  
**License:** MIT © 2026 Duaner Daniel Wang / ddanielwang

| Unified Home | Inertia Measurement · Demo / live |
|:---:|:---:|
| ![Home](docs/measurement/screenshot-home-light.png) | ![Inertia Measurement](docs/measurement/screenshot-measurement-light.png) |

| RPM Preflight | Figures & Report |
|:---:|:---:|
| ![RPM Preflight](docs/preview-en.png) | ![Figures & Report](docs/measurement/screenshot-studio-light.png) |

| Inertia Measurement range analysis | Studio range metrics |
|:---:|:---:|
| ![Inertia Measurement range](docs/measurement/screenshot-range-measurement.png) | ![Studio range](docs/measurement/screenshot-range-studio.png) |

---

## Contents / 目录

1. [Platform overview / 平台概览](#platform)
2. [Online Vercel mode vs local full app / 线上模式与本地完整版](#modes)
3. [Quick start / 快速开始](#quick-start)
4. [Inertia Measurement / 惯性测量](#measurement)
5. [Figures & Report / 图表与报告](#studio)
6. [RPM Preflight / 实验前预演](#design)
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
| `/` | Home | Launcher for the three modules below |
| `/design/` | RPM Preflight | SO(3) single/dual-axis RPM simulation, dwell heat, residual convergence and tail-cycle mean, strategy report, Figure Lab and theory CSV export |
| `/measure/` | Inertia Measurement | Live BLE for the compatible im600, CSV replay, built-in Demo, cumulative taSMG, GVT sphere, spatial view, residual-gravity engine and selectable-range metrics |
| `/figures/` | Figures & Report | Custom-range taSMG, 3-axis, GVT, theory overlays and report packages; online CSV import uses the serverless endpoint |

The table has four routes: Home plus the three modules. Home links to all three modules, and the four routes share one light, text-first interface. The RPM Preflight source is a React/Three.js SPA. Inertia Measurement and Figures & Report use vanilla browser code; locally they use a Python stdlib + BLE server, while Vercel runs a stateless Python function for online Figures & Report. No npm/CDN dependency is required by those pages.

**中文**

| 路径 | 模块 | 功能 |
| --- | --- | --- |
| `/` | Home | 下方三个模块的启动入口 |
| `/design/` | RPM Preflight（预演） | SO(3) 单轴/双轴 RPM 仿真、停留热力、残余重力收敛、风险提示、策略报告、图像工作台与理论 CSV 导出 |
| `/measure/` | Inertia Measurement | 兼容 im600 的实时 BLE、CSV 回放、内置演示、累积 taSMG、GVT 球体、空间视图、残余重力引擎与可选时间段指标 |
| `/figures/` | Figures & Report | 自定义时间段 taSMG、三轴、GVT、理论叠加、区间指标、单独导出与报告包 |

路由表共四项：Home 加三个模块。Home 链接全部三个模块，四个路由使用统一的浅色、文字优先视觉语言。RPM Preflight 是 React/Three.js 单页应用；Inertia Measurement 与 Figures & Report 使用原生浏览器代码；本地运行时使用 Python 标准库 + BLE 服务器，Vercel 上 Figures & Report 使用无状态 Python 函数。这两个页面不依赖 npm/CDN。

---

<a id="modes"></a>
## 2. Online Vercel mode vs local full app / 线上模式与本地完整版

**English**

The repository supports two build targets:

- **Static site (`npm run build:site`)** — the target deployed by Vercel. It contains Home, RPM Preflight, Inertia Measurement and Figures & Report. There is no persistent local Python server on Vercel, so Inertia Measurement starts automatically in **Demo** with a smooth synthetic RPM/motion segment. Figures & Report remains a real workbench: it imports a CSV (and optional theory CSV) in the browser and sends it to the stateless `/api/studio_online` Python function for figures, range metrics and report packages. Files up to about 4 MB work online; larger logs, live BLE, Inertia Measurement CSV replay/import and Inertia Measurement recording remain local. The serverless function is configured in `vercel.json` and uses the same `trajviz/studio.py` code as the local app.
- **Local full site (`npm run build:local`)** — builds RPM Preflight into `measurement/web/design/` and then runs the included Python server. This keeps the complete localhost functionality: im600 BLE, CSV replay and generic CSV import, custom ranges, Matplotlib figures and ZIP reports.

The static site detects the absence of `/api/health` and switches Inertia Measurement to Demo; Figures & Report switches to its online CSV workflow. A visible sidebar card in Inertia Measurement and a banner in Figures & Report explain the boundary. There are no fake API calls or unhandled errors in the online mode.

**中文**

本仓库支持两种构建目标：

- **静态站点（`npm run build:site`）** — Vercel 使用此目标。包含 Home、RPM Preflight、Inertia Measurement 与 Figures & Report。Vercel 不运行持久的本地 Python 服务器，因此 Inertia Measurement 会自动进入**演示**模式并播放一段平滑的合成 RPM/运动数据。Figures & Report 仍是真实工作台：浏览器导入 CSV（及可选理论 CSV），由无状态的 `/api/studio_online` Python 函数生成图像、区间指标和报告包。约 4 MB 以内的文件可在线处理；更大的日志、实时 BLE、Inertia Measurement 的 CSV 回放/导入与记录仍保留在本地。`vercel.json` 配置该无服务器函数，并复用与本地相同的 `trajviz/studio.py` 代码。
- **本地完整站点（`npm run build:local`）** — 将 RPM Preflight 构建到 `measurement/web/design/`，然后运行随附的 Python 服务器。localhost 的完整功能保持不变：im600 BLE、CSV 回放与通用 CSV 导入、自定义时间段、Matplotlib 图像与 ZIP 报告。

静态站点会检测 `/api/health` 是否存在，Inertia Measurement 自动切换到演示，Figures & Report 切换到在线 CSV 流程。Inertia Measurement 右侧边栏卡片和 Figures & Report 横幅会说明边界。线上模式不会产生虚假 API 调用或未处理错误。

---

<a id="quick-start"></a>
## 3. Quick start / 快速开始

**English**

> [!IMPORTANT]
> **No accounts. No telemetry. Local by default.** The bundled Python server has no authentication; run it on `127.0.0.1` or a trusted LAN only. Use `--no-ble` to run offline replay, CSV import, Demo and figures without a sensor. The hosted Demo runs in the browser without the local backend.

Prerequisites: Node.js 22 (Vite 8), npm, Python 3.11+, and optionally the compatible im600 BLE sensor.

**Local full app**

```bash
git clone https://github.com/ddanielwang/rpm-gravity-lab.git
cd rpm-gravity-lab
npm install
npm run build:local                 # optional; builds RPM Preflight into measurement/web/design

cd measurement
python -m venv .venv && source .venv/bin/activate
python -m pip install -r requirements.txt
python -m trajviz.server --rate 100 --report-tag 0x0FFF --port 8765
```

Open <http://127.0.0.1:8765/>. Use `--no-ble` for replay, CSV import, Demo and figures without a sensor. The server can also be started before `build:local`; Inertia Measurement still works, while `/design/` becomes available after the build.

**Static site build (what Vercel uses)**

```bash
npm install
npm run build:site
npx serve dist-site
```

The output is `dist-site/`: `index.html` (Home), `design/`, `measure/`, `figures/` and a redirect at `measure/studio.html`. On Vercel, Inertia Measurement is the built-in Demo and Figures & Report calls the Python serverless function configured in `vercel.json`; Inertia Measurement live/replay remains local.

**中文**

> [!IMPORTANT]
> **无账户、无遥测、本地优先。** 随附的 Python 服务没有认证，请仅运行在 `127.0.0.1` 或可信局域网。使用 `--no-ble` 可离线进行回放、CSV 导入、演示和出图。线上 Demo 完全在浏览器中运行，不需要本地后端。

运行环境：Node.js 22（Vite 8）、npm、Python 3.11+，以及可选的兼容 im600 BLE 传感器。

**本地完整应用**

```bash
git clone https://github.com/ddanielwang/rpm-gravity-lab.git
cd rpm-gravity-lab
npm install
npm run build:local                 # 可选：将 RPM Preflight 构建到 measurement/web/design

cd measurement
python -m venv .venv && source .venv/bin/activate
python -m pip install -r requirements.txt
python -m trajviz.server --rate 100 --report-tag 0x0FFF --port 8765
```

打开 <http://127.0.0.1:8765/>。没有传感器时使用 `--no-ble` 进行回放、CSV 导入、演示和图像生成。也可以在 `build:local` 之前启动服务器；Inertia Measurement 仍可工作，`/design/` 会在构建后可用。

**静态站点构建（Vercel 使用）**

```bash
npm install
npm run build:site
npx serve dist-site
```

输出为 `dist-site/`：`index.html`（Home）、`design/`、`measure/`、`figures/`，以及 `measure/studio.html` 重定向。在 Vercel 上，Inertia Measurement 使用内置演示，Figures & Report 调用 `vercel.json` 配置的 Python 无服务器函数；Inertia Measurement 的实时/回放功能保留在本地。

---

<a id="measurement"></a>
## 4. Inertia Measurement / 惯性测量

**English**

The Inertia Measurement page selects **Live**, **Replay**, or **Demo** and supports **Spatial** and **RPM** views.

- **Demo** — a built-in 30 s smooth synthetic motion segment loops automatically. It is generated through the real pipeline with 50 Hz frames, zero gaps and a closed 3D trajectory; the trajectory, taSMG, telemetry, residual-gravity engine and RPM sphere move without BLE or a local backend. The demo is available locally too.
- **Live BLE** — only the compatible im600-V3.13 firmware/hardware is supported. This is not a generic third-party BLE driver. If BLE is unavailable, the page says so and offers Replay when sessions exist or Demo. Other sensors should use the local CSV import path.
- **Replay** — the progress bar is draggable. Seeking re-prerolls the pipeline to preserve cumulative metrics, but keeps the previous frame/visual and shows the requested target while the server catches up instead of restarting at zero; speed is a free numeric field (0.1–100×) and speed changes keep the current position.
- **Telemetry window** — the Window control is a custom numeric input, default 60 s (white field, black text), replacing the old 10/30/60 s buttons.
- **Spatial view** — includes the square world-axis gizmo with a light gray background.
- **RPM view** — body-fixed sphere with a fixed open-front axis box whose nine retained edges belong only to the left/right/floor faces and whose labels follow the three outer edges, Preflight-style grey latitude/longitude grid, Trajectory always visible as a thin red GVT trail, independent white/transparent sphere and image background, optional reference grid, selectable current/cumulative gravity vectors, SVG + PNG image export and the residual-gravity engine. The sphere no longer shows colored heat dots by default; the coordinate system stays fixed while only the gravity vector travels.
- **Range analysis** — directly under the Residual gravity engine, select Start/End, use Full session / Last 10 min / Last 10 s, and compute the same RpmEngine metrics for that interval, its final 10 s window and its end instant. Export metrics as CSV or JSON. This is available for local replay/imported sessions.
- **Recording** — canonical CSV writing through the File System Access API, with download fallback. Import uses real upload bytes and server stages; no fake percentage.
- **Import CSV** — local-only on Inertia Measurement. Generic column mapping is the intended external-sensor path (see [CSV compatibility](#csv)). Online, Inertia Measurement uses Demo; Figures & Report has its own online CSV import.

**中文**

Inertia Measurement 页面选择 **Live**、**Replay** 或 **Demo**，并支持 **Spatial** 与 **RPM** 视图。

- **Demo（演示）** — 内置 30 s 平滑合成运动片段自动循环播放。通过真实管线以 50 Hz 生成，无丢帧，3D 轨迹闭合；轨迹、taSMG、遥测、残余重力引擎和 RPM 球体无需 BLE 或本地后端即可动态显示；本地也可使用演示。
- **Live BLE（实时）** — 仅支持兼容的 im600-V3.13 固件/硬件，不是通用第三方 BLE 驱动。BLE 不可用时会明确提示，并在有会话时提供回放或演示；其他传感器请使用本地 CSV 导入。
- **Replay（回放）** — 进度条可拖动；跳转会预跑流水线以保留累计指标，但会保留上一帧画面并显示目标位置，服务器追上时不会回到开头重新加载；倍速为自由数值输入框（0.1–100×），改变倍速时保留当前位置。
- **Telemetry 窗口** — Window 改为自定义数值输入框，默认 60 s（白底黑字），取代原来的 10/30/60 s 按钮。
- **Spatial 视图** — 包含方形、浅灰色底的世界坐标轴方向指示器。
- **RPM 视图** — 机体系球体与固定开口坐标框，仅保留左/右/底三面及其九条棱，坐标名称贴合三条外侧棱；使用与 Preflight 一致的灰色经纬网格；始终显示 Trajectory（细红色 GVT 轨迹）；球面与图像背景可分别选择白色/透明，参考经纬线可开关，当前/累积重力矢量可分别勾选，支持导出 SVG + PNG 与残余重力引擎。默认不再显示彩色热力点；坐标系固定，只有重力矢量运动。
- **Range analysis（区间分析）** — 位于残余重力引擎正下方，可选择 Start/End，使用 Full session / Last 10 min / Last 10 s，用同一 RpmEngine 计算该区间、其末尾 10 s 窗口及末端瞬时值；可导出 CSV/JSON。此功能适用于本地回放/导入会话。
- **Recording（记录）** — 通过 File System Access API 写入规范 CSV，不支持时回退下载。导入使用真实上传字节与服务端阶段，不伪造百分比。
- **Import CSV（导入）** — Inertia Measurement 仅限本地。通用列映射是外部传感器的主要接入方式（见 [CSV 兼容](#csv)）。线上 Inertia Measurement 使用演示；Figures & Report 提供独立的在线 CSV 导入。

---

<a id="studio"></a>
## 5. Figures & Report / 图表与报告

**English**

`/figures/` is the offline figure and report workbench.

- Full local mode: select any recorded/imported session, custom Start/End, cumulative origin, units and limits; render cumulative taSMG (linear/log), 3-axis acceleration/gyro, and GVT; overlay a theory CSV; choose Inertia Measurement/Theory/Both; select white/transparent background; toggle GVT start/end markers; export standalone PNG/SVG/PDF images and a ZIP report containing four figures, `summary.csv`, `summary.json`, `range-metrics.csv`, `range-metrics.json`, `report.md` and `report.html`.
- The GVT figure is rebuilt to the Preflight sphere language: opaque white sphere, the same five-latitude/twelve-meridian grey grid, anti-aliased thin red trajectory, three back panels with four-cell aligned grids, no numeric tick labels, and `X-axis` / `Y-axis` / `Z-axis` labels on the box edges.
- The same RpmEngine metrics as Inertia Measurement can be refreshed independently and exported as CSV or JSON. The report package includes the selected-range engine metrics.
- Changing a configuration field now schedules an automatic preview refresh after a short debounce; the existing job progress bar reports longer local or online renders. The Generate preview button remains available for an explicit refresh.
- Online mode: the page imports a measurement CSV (and optional theory CSV) in the browser and calls the stateless serverless endpoint for custom figures, range metrics and report packages. Files up to about 4 MB work online; larger logs and Inertia Measurement live/replay functionality stay local. Imported CSVs can be used with custom ranges, all figure types, theory overlays and downloads.
- Imported sessions can still trigger the automatic figure + report + metrics flow when the local backend is running.

**中文**

`/figures/` 是离线图像与报告工作台。

- 本地完整模式：选择任意已记录/导入会话、自定义 Start/End、累积起点、单位与范围；渲染累积 taSMG（线性/对数）、三轴加速度/角速度和 GVT；叠加理论 CSV；选择实测/理论/两者；选择白色或透明背景；切换 GVT 起止端点；导出单独 PNG/SVG/PDF 图像和 ZIP 报告包，内含四张图、`summary.csv`、`summary.json`、`range-metrics.csv`、`range-metrics.json`、`report.md` 与 `report.html`。
- GVT 图像按 Preflight 球体重构：白色不透明球面、相同的五纬线/十二经线灰色网格、平滑抗锯齿的细红线、三个背板及四格对齐网格，不显示数字刻度，`X-axis` / `Y-axis` / `Z-axis` 贴近对应棱线。
- 与 Inertia Measurement 相同的 RpmEngine 指标可独立刷新，并导出 CSV 或 JSON；报告包包含所选时间段的引擎指标。
- 修改配置项后会在短暂防抖后自动刷新预览；较慢的本地或在线渲染仍通过现有进度条显示。Generate preview 按钮可手动立即刷新。
- 线上模式：浏览器导入测量 CSV（及可选理论 CSV），由无状态无服务器接口生成自定义图像、区间指标和报告包。约 4 MB 以内的文件可在线处理；更大的日志与 Inertia Measurement 的实时/回放功能保留在本地。导入的 CSV 支持自定义时间段、所有图像类型、理论叠加与下载。
- 本地后端运行时，导入会话仍可自动触发图像、报告与指标的生成流程。

---

<a id="design"></a>
## 6. RPM Preflight / 实验前预演

**English**

The RPM Preflight module is the browser-only SO(3) RPM pre-flight simulator. Its complete source, physics, presets, report, accessibility and Figure Lab documentation is in **[DESIGN.md](DESIGN.md)**. Recent additions and checks relevant to this platform:

- Text-only brand; numeric controls replace sliders; only two sphere-layer toggles (heat and red GVT trajectory), now placed in the same display row as image background, sphere, reference grid and vectors.
- Home and all three module tabs share one pure-black square favicon with a white Apple-style bold **R** and no outer border. The top navigation uses plain black links without underlines across RPM Preflight, Inertia Measurement and Figures & Report; on Figures & Report it sits directly to the right of the title.
- Image background and sphere fill are independently selectable (white/transparent); reference grid and current/cumulative gravity vectors are options when the sphere is transparent. The coloured X/Y/Z axes and floating labels are replaced by an open-front box with only the left wall, right wall and floor and their nine edges; X-axis, Y-axis and Z-axis labels lie on the three connected outer edges following the box perspective. View presets were removed in favour of a single Reset view button; layer controls are text chips without icons.
- Figure Lab exports ideal theory CSV for reuse in Figures & Report.
- **High-speed GVT sampling**: the live GVT path vertex budget now scales with the rotation turn count (up to the 320k simulation sample cap), instead of always decimating to 9k vertices. Low-speed paths retain the previous 9k-vertex budget, while fast/high-turn protocols no longer collapse into dashed chord artifacts.
- **Tail-cycle residual mean** under the Live diagnostics METRIC table: averages |ḡ(t)| over the last complete rotation/common period inside the final 10% of the run. If one period exceeds 10% (or a dual schedule has no common period), it shows `Phase-sensitive` instead of a value.
- The exact-zero residual at integer-turn boundaries was verified as mathematical full-period cancellation, not truncation, out-of-range indexing or division by zero. `recordResidual` uses a valid prefix sum and a positive interval count; the endpoint value can cancel to ~1e-17 g. The tail-cycle mean is the requested endpoint-robust companion metric; existing residual metrics and curves are unchanged.
- All `i` info buttons now use a light hover card with dark text; the “parameters changed, recomputing…” pill is light; a faint divider separates the dual-axis summary from Reset.

**中文**

RPM Preflight 模块是纯浏览器的 SO(3) RPM 实验前预演器。完整源码、物理、预设、报告、可访问性与图像工作台文档见 **[DESIGN.md](DESIGN.md)**。与本平台相关的近期补充与检查：

- 品牌仅保留文字；参数控制台以数值输入替代滑杆；球面仅保留热力与红色 GVT 轨迹两个图层开关，并与图像背景、球面、参考经纬线、矢量放在同一显示行。
- 首页与三个模块页共用同一个纯黑方形、白色 Apple 风格粗体 **R** 的站点图标（无白色外框）；RPM Preflight、Inertia Measurement 与 Figures & Report 顶部导航统一为无下划线的黑色链接，Figures 导航位于标题右侧。
- 图像背景与球面可分别选择白色/透明；透明球面上可分别显示当前重力矢量与累积重力矢量，参考经纬线可开关。原有彩色 X/Y/Z 坐标轴与悬空标签改为仅保留左墙、右墙、底面及其九条棱的开口坐标框；X-axis、Y-axis、Z-axis 按透视贴合在首尾相连的三条外侧棱上。视角预设已移除，只保留 Reset view；Layers 使用无图标文字选项。
- Figure Lab 可导出理想理论 CSV，供 Figures & Report 复用。
- **高速 GVT 采样**：实时 GVT 路径的顶点预算现在随旋转圈数自适应（最高可到 320k 仿真样本上限），而不是始终抽稀到 9k 顶点。低速路径保持原有 9k 顶点预算；高速/多圈协议不再变成虚线弦段伪影。
- **尾段周期残余均值** 位于 Live diagnostics METRIC 表格下方：对总时长最后 10% 内最后一个完整旋转/共同周期的 |ḡ(t)| 求均值。若一个周期超过 10%（或双轴没有共同周期），则显示 `Phase-sensitive` 而不显示数值。
- 整数圈边界上残余重力显示为 0 已确认是数学上的整周期抵消，不是截断、越界索引或除零。`recordResidual` 使用有效前缀和与正区间数；端点值可抵消至约 1e-17 g。尾段周期均值是所需的抗端点指标；原有残余指标、曲线与导出未改动。
- 所有 `i` 信息按钮改为浅色悬停卡片 + 深色文字；“parameters changed, recomputing…” 提示改为浅色；双轴摘要与 Reset 之间增加一条很淡的分隔线。

---

<a id="csv"></a>
## 7. CSV compatibility and column mapping / CSV 兼容与列映射

**English**

Generic CSV import with column mapping is the recommended way to use non-im600 sensors. Inertia Measurement imports in the local Python backend. Figures & Report additionally supports online CSV import through the serverless endpoint (about 4 MB); larger logs and Inertia Measurement replay/import stay local.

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

External users should not expect arbitrary BLE sensors to connect to Live BLE. The compatible live device is the im600-V3.13; otherwise use local Inertia Measurement CSV, online Figures & Report CSV, or the built-in Demo.

**中文**

通用 CSV 导入与列映射是使用非 im600 传感器的推荐方式。Inertia Measurement 在本地 Python 后端导入；Figures & Report 还支持通过无服务器接口在线导入 CSV（约 4 MB）；更大的日志与 Inertia Measurement 回放/导入保留在本地。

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

不应期望任意 BLE 传感器都能连接 Live BLE。兼容的实时设备是 im600-V3.13；其他传感器可使用本地 Inertia Measurement CSV、在线 Figures & Report CSV 或内置演示。

---

<a id="demo"></a>
## 8. Demo data / 演示数据

**English**

- Inertia Measurement Demo is a 30 s synthetic loop generated through the real Python pipeline: smooth 3D rotation and closed translational motion, 50 Hz frames, no gaps and zero quality errors. Frames, pipeline snapshots, residual metrics and GVT/heat data are stored in `measurement/web/measure/demo-data.js`; the browser plays them at their original relative timing and loops. No physics is reimplemented in JavaScript.
- The auto-selection rule is: fetch `/api/health`; if there is no JSON health response, no BLE/backend is available and Demo starts automatically. Otherwise the local full app starts in its normal Live/Replay workflow. Demo is always available from the source selector.
- The Inertia Measurement sidebar notice and source labels make the local-only Inertia Measurement features explicit: Live BLE hardware compatibility and Inertia Measurement CSV replay/import. Figures & Report has its own online CSV workflow.

**中文**

- Inertia Measurement 演示是通过真实 Python 管线生成的 30 s 平滑合成循环：3D 旋转与闭合平移轨迹、50 Hz 帧、无丢帧、零质量错误。帧、管线快照、残余指标与 GVT/热力数据存于 `measurement/web/measure/demo-data.js`；浏览器按原始相对时间播放并循环，没有在 JavaScript 中重写物理。
- 自动选择规则：请求 `/api/health`；若没有 JSON 健康响应，则没有 BLE/后端，自动进入演示。否则本地完整应用按正常 Live/Replay 流程启动。也可随时从来源选择器手动进入演示。
- Inertia Measurement 右侧边栏提示与来源标签明确标出仅限 Inertia Measurement 本地的功能：实时 BLE 硬件兼容性与 CSV 回放/导入。Figures & Report 有独立的在线 CSV 流程。

---

<a id="layout"></a>
## 9. Repository layout / 仓库结构

**English**

```text
rpm-gravity-lab/
├── src/                     RPM Preflight SPA source (React + Three.js + TypeScript)
├── docs/                    RPM Preflight screenshots and measurement screenshots
├── measurement/
│   ├── web/                 Home, Inertia Measurement and Figures & Report static pages
│   │   └── measure/         app.js, scene.js, charts, studio, demo-data.js
│   ├── trajviz/             Python backend: BLE, replay, pipeline, RpmEngine, studio
│   ├── tests/
│   └── requirements.txt
├── api/
│   └── studio_online.py     Stateless online Figures & Report endpoint
├── requirements.txt         Python deps for the Vercel studio function
├── scripts/
│   ├── build-site.mjs       Whole-site static build for Vercel
│   └── build-local.mjs      Build RPM Preflight into measurement/web/design for localhost
├── DESIGN.md                Detailed RPM Preflight reference
├── vercel.json              Vercel buildCommand + outputDirectory
└── README.md
```

The root Vite app is the RPM Preflight module. The Inertia Measurement server serves `measurement/web/` and its own `rpm_logs/` when run locally. `dist-site/` and `measurement/web/design/` are generated and ignored by Git.

**中文**

```text
rpm-gravity-lab/
├── src/                     RPM Preflight 单页应用源码（React + Three.js + TypeScript）
├── docs/                    RPM Preflight 截图与 Inertia Measurement 截图
├── measurement/
│   ├── web/                 Home、Inertia Measurement 与 Figures & Report 静态页面
│   │   └── measure/         app.js、scene.js、图表、studio、demo-data.js
│   ├── trajviz/             Python 后端：BLE、回放、管线、RpmEngine、studio
│   ├── tests/
│   └── requirements.txt
├── api/
│   └── studio_online.py     无状态在线 Figures & Report 接口
├── requirements.txt         Vercel studio 函数的 Python 依赖
├── scripts/
│   ├── build-site.mjs       Vercel 整站静态构建
│   └── build-local.mjs      将 RPM Preflight 构建到 measurement/web/design 供本地使用
├── DESIGN.md                RPM Preflight 详细参考
├── vercel.json              Vercel buildCommand 与 outputDirectory
└── README.md
```

根目录 Vite 应用是 RPM Preflight 模块。Inertia Measurement 服务器在本地运行时提供 `measurement/web/` 及自己的 `rpm_logs/`。`dist-site/` 与 `measurement/web/design/` 是生成物，由 Git 忽略。

---

<a id="vercel"></a>
## 10. Vercel deployment / Vercel 部署

**English**

1. Create/import the GitHub repository `ddanielwang/rpm-gravity-lab` in Vercel.
2. Framework preset: **Other** (no framework). `vercel.json` already sets:
   - **Build Command:** `npm run build:site`
   - **Output Directory:** `dist-site`
3. Deploy. Vercel serves Home at `/`, RPM Preflight at `/design/`, Inertia Measurement at `/measure/` and Figures & Report at `/figures/`. `api/studio_online.py` becomes `/api/studio_online`.
4. No environment variables are needed. The Figures serverless function needs Python and `requirements.txt` (numpy/matplotlib); Vercel installs these automatically. It does not run the BLE or Inertia Measurement replay backend; those stay local. The static site clearly labels that boundary. The online Figures upload limit is about 4 MB; larger logs use the local app.

Recommended Node version: Node 22 (`.nvmrc`).

Do not add SPA rewrites for `/api/*`; the Demo auto-detection relies on `/api/health` being absent. Unknown static routes should remain 404 rather than returning the Home HTML.

**中文**

1. 在 Vercel 中创建或导入 GitHub 仓库 `ddanielwang/rpm-gravity-lab`。
2. 框架预设选择 **Other**（无框架）。`vercel.json` 已设置：
   - **Build Command：** `npm run build:site`
   - **Output Directory：** `dist-site`
3. 部署后 Vercel 在 `/` 提供 Home、`/design/` 提供 RPM Preflight、`/measure/` 提供 Inertia Measurement、`/figures/` 提供 Figures & Report；`api/studio_online.py` 对应 `/api/studio_online`。
4. 无需环境变量。Figures 无服务器函数需要 Python 与 `requirements.txt`（numpy/matplotlib），Vercel 会自动安装。它不运行 BLE 或 Inertia Measurement 回放后端，这些功能保留在本地；静态站点会明确标出边界。在线 Figures 上传限制约 4 MB；更大的日志请使用本地应用。

推荐 Node 版本：Node 22（`.nvmrc`）。

不要为 `/api/*` 添加 SPA 重写；演示模式的自动检测依赖 `/api/health` 不存在。未知静态路由应保持 404，而不是返回 Home HTML。

---

<a id="verification"></a>
## 11. Verification / 验证

**English**

- Python unit tests: 23 passing (`python -m unittest discover -s tests`).
- Inertia Measurement self-test: PASS.
- RPM Preflight: `npx tsc --noEmit` and `npm run build` pass.
- Static whole-site build: `npm run build:site` passes; `dist-site` contains Home, RPM Preflight, Inertia Measurement and Figures & Report.
- Headless browser (Chrome 159):
  - Home, RPM Preflight, Inertia Measurement and Figures & Report load from the static site with no console errors;
  - Inertia Measurement automatically enters Demo without `/api/health`; frames advance and the demo loops; Live/Replay click attempts show the local-backend/hardware message;
  - Figures & Report online mode imports a CSV (and optional theory), loads a real figure, range metrics and a downloadable report package;
  - Range analysis, replay seeking and numeric speed/window inputs were exercised on a local backend;
  - Preflight tail-cycle metric, light tooltips, light recompute pill and sidebar divider were checked;
  - RPM Preflight lab links remain visible under `/design/` even without `/api/health`.

**中文**

- Python 单元测试：23 项通过（`python -m unittest discover -s tests`）。
- Inertia Measurement 自检：PASS。
- RPM Preflight：`npx tsc --noEmit` 与 `npm run build` 通过。
- 整站静态构建：`npm run build:site` 通过；`dist-site` 包含 Home、RPM Preflight、Inertia Measurement 与 Figures & Report。
- 无头浏览器（Chrome 159）：
  - 静态站点中的 Home、RPM Preflight、Inertia Measurement 与 Figures & Report 均加载成功，控制台无错误；
  - 缺少 `/api/health` 时 Inertia Measurement 自动进入演示，帧持续推进并循环；点击 Live/Replay 会显示本地后端/硬件说明；
  - Figures & Report 在线模式可导入 CSV（及可选理论）、加载真实图像、区间指标并下载报告包；
  - 区间分析、回放跳转与数值窗口/倍速输入已在本地后端验证；
  - Preflight 尾段周期指标、浅色信息提示、浅色 recompute 提示与边栏分隔线已检查；
  - 即使没有 `/api/health`，`/design/` 下的实验室导航链接仍显示。

---

<a id="limitations"></a>
## 12. Limitations / 已知边界

**English**

- The online Vercel deployment does not run the local BLE/Inertia Measurement replay backend. Inertia Measurement is a built-in Demo online; Figures & Report has a real online CSV path with an approximately 4 MB upload limit.
- Live BLE supports only the compatible im600-V3.13 hardware/firmware. Other sensors must use Inertia Measurement CSV locally or the online Figures & Report CSV path. The browser does not claim generic BLE interoperability.
- Online Figures & Report runs Matplotlib in a stateless serverless function. Vercel Functions request-body/compute limits mean a file of hundreds of MB (for example 512 MB) cannot be processed through the online endpoint; use the local server for such logs.
- No external positioning; inertial trajectories are relative. Yaw/vertical error accumulates without a magnetometer or barometer.
- The built-in Demo uses a recorded synthetic sample, not live hardware. It is not a calibration reference.
- RPM Preflight is a pre-flight approximation for gravity-direction distribution; it is not a metrology calibration or a safety controller.

**中文**

- Vercel 线上部署不运行本地 BLE 与 Inertia Measurement 回放后端。Inertia Measurement 在线提供内置演示；Figures & Report 提供真实在线 CSV 流程，上传限制约 4 MB。
- Live BLE 仅支持兼容的 im600-V3.13 硬件/固件。其他传感器可使用本地 Inertia Measurement CSV 或在线 Figures & Report CSV；浏览器不宣称通用 BLE 互操作。
- 线上 Figures & Report 在无状态无服务器函数中运行 Matplotlib。受 Vercel Functions 请求体与执行限制影响，数百 MB 的文件（例如 512 MB）无法通过在线接口处理；请使用本地服务器。
- 无外部定位；惯性轨迹为相对轨迹。没有磁力计或气压计时，偏航与垂直误差会累积。
- 内置演示使用录制好的合成样例，而非实时硬件，不是标定基准。
- RPM Preflight 是重力方向分布的实验前近似，不是计量校准或安全控制器。

---

<a id="license"></a>
## 13. License and credits / 许可与致谢

**English**

MIT © 2026 Duaner Daniel Wang / ddanielwang. See [LICENSE](LICENSE). Inertia Measurement uses vendored Three.js (MIT, see `measurement/web/measure/vendor/LICENSE-three.txt`); RPM Preflight uses React, React DOM and Three.js under their respective licenses. No analytics, accounts or external APIs are used by the local site.

**中文**

MIT © 2026 Duaner Daniel Wang / ddanielwang，详见 [LICENSE](LICENSE)。Inertia Measurement 使用随仓库附带的 Three.js（MIT，见 `measurement/web/measure/vendor/LICENSE-three.txt`）；RPM Preflight 使用 React、React DOM 与 Three.js，遵循各自许可。本地站点不使用分析脚本、账号或外部 API。

### Citation / 引用

**English:** If you use RPM Gravity Laboratory in research or teaching, cite it using the machine-readable metadata in [CITATION.cff](CITATION.cff).

**中文：** 如在研究或教学中使用 RPM 重力实验平台，请通过 [CITATION.cff](CITATION.cff) 中的机器可读元数据引用。

---

### Detailed RPM Preflight reference / RPM Preflight 详细参考

For the complete RPM Preflight physics, state model, preset tables, report schema, accessibility, benchmarks and original figures, see **[DESIGN.md](DESIGN.md)**.

完整的 RPM Preflight 物理、状态模型、预设表、报告结构、可访问性、性能基准与原始图表见 **[DESIGN.md](DESIGN.md)**。
