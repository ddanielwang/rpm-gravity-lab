const $ = (id) => document.getElementById(id);

const STRINGS = {
  en: {
    'page.title': 'Figures & Report · RPM Gravity Laboratory',
    'header.sub': 'Figures & Report',
    'nav.home': 'Home', 'nav.preflight': 'RPM Preflight', 'nav.measure': 'Inertia Measurement',
    'title.eyebrow': 'OFFLINE ANALYSIS', 'title.h1': 'Figures & Report',
    'title.lede': 'Select any recorded session, choose a time range and axis limits, then export journal-ready figures or a complete report package.',
    'action.import': 'Import CSV', 'action.refresh': 'Refresh sessions',
    'field.session': 'Session', 'field.start': 'Start (s)', 'field.end': 'End (s)', 'field.origin': 'Cumulative origin',
    'origin.range': 'Selected range', 'origin.session': 'Session start',
    'field.figureEyebrow': 'FIGURE', 'field.configuration': 'Configuration', 'field.figure': 'Figure',
    'figure.tasm': 'Cumulative taSMG', 'figure.axes': '3-axis acceleration & gyro', 'figure.gvt': 'GVT sphere',
    'field.format': 'Format', 'field.dpi': 'DPI', 'field.width': 'Width (in)', 'field.height': 'Height (in)',
    'field.title': 'Title (optional)', 'placeholder.title': 'Automatic title', 'field.legend': 'Legend', 'field.grid': 'Grid', 'field.sphere': 'Sphere surface', 'field.referenceGrid': 'Reference grid',
    'field.background': 'Background', 'background.white': 'White', 'background.transparent': 'Transparent',
    'field.lever': 'Lever arm r (m)',
    'field.unit': 'taSMG unit', 'field.scale': 'Scale', 'field.log': 'Logarithmic',
    'field.yminAuto': 'Y min (auto)', 'field.ymaxAuto': 'Y max (auto)',
    'curve.actual': 'Measured', 'curve.theory': 'Theory', 'curve.loadTheory': 'Load theory CSV',
    'curve.hint': 'Theory can be an ideal.csv with ideal_x_model/ideal_y_model/ideal_z_model or a CSV with time and AX/AY/AZ. The reported cumulative taSMG is in g.',
    'field.accelUnit': 'Acceleration unit', 'field.accMin': 'Accel Y min', 'field.accMax': 'Accel Y max',
    'field.gyroMin': 'Gyro Y min', 'field.gyroMax': 'Gyro Y max', 'field.elev': 'Elevation (°)', 'field.azim': 'Azimuth (°)',
    'gvt.start': 'Start marker', 'gvt.end': 'End marker',
    'gvt.hint': 'Curve is red. Start/end markers follow these switches in the preview, all exports and the report package.',
    'action.generate': 'Generate preview', 'action.download': 'Download figure',
    'action.report': 'Build report package', 'action.downloadReport': 'Download report package',
    'preview.eyebrow': 'PREVIEW', 'preview.placeholder': 'Choose a session and generate a figure. Figures are rendered at the selected size and DPI; SVG and PDF remain vector.',
    'preview.hint': 'Cumulative taSMG is the magnitude of the mean body-frame acceleration vector. Selected range restarts at Start; Session start keeps earlier samples in the cumulative mean while plotting only the selected window.',
    'preview.hintAxes': 'Three-axis acceleration and angular rate are shown per sample. AX/AY/AZ preserve gravity while gravity-compensated channels remain available; y-axis limits and acceleration units follow the configuration.',
    'preview.hintGvt': 'Gravity-vector trajectory in the body frame over the selected range. Start/end markers, camera view, background and layer switches are reflected in exports.',
    'preview.tasm': 'Cumulative taSMG', 'preview.axes': 'Three-axis acceleration and angular rate', 'preview.gvt': 'Gravity vector trajectory',
    'meta.rows': 'rows', 'meta.valid': 'valid frames', 'meta.hz': 'Hz', 'meta.seconds': 's',
    'theory.loaded': 'Theory CSV available', 'theory.absent': 'No theory CSV', 'theory.validating': 'Validating theory CSV…',
    'progress.working': 'Working…', 'progress.uploading': 'Uploading {name}', 'progress.indexing': 'Indexing session…',
    'progress.loading': 'Loading selected CSV', 'progress.computing': 'Computing taSMG and sensor channels',
    'progress.rendering': 'Rendering figure', 'progress.report': 'Rendering report figures',
    'progress.packaging': 'Packaging report', 'progress.done': 'Done', 'progress.validating': 'Validating uploaded file…',
    'metrics.eyebrow': 'RANGE METRICS', 'metrics.title': 'Residual gravity engine',
    'metrics.copy': 'Range metrics use the same RPM engine as Measurement. The selected Start/End and cumulative origin are used; the end window is the final 10 s of the selected range.',
    'metrics.refresh': 'Refresh metrics', 'metrics.exportCsv': 'Metrics CSV', 'metrics.exportJson': 'Metrics JSON',
    'metrics.placeholder': 'Generate a figure or refresh the range metrics to see residual gravity, coverage, gyroscope and centrifugal values.',
    'metrics.ready': 'Range metrics ready.', 'metrics.failed': 'Range metrics failed.', 'metrics.loading': 'Calculating range metrics…',
    'range.section.range': 'Selected range', 'range.section.window': 'End 10 s window', 'range.section.instant': 'At range end',
    'range.residual': 'Residual ‖mean(A)‖', 'range.residualPct': 'Residual / g', 'range.coverage': 'Range coverage', 'range.meanAbsA': 'Mean |A|',
    'range.gyroMean': 'Gyro mean', 'range.gyroRms': 'Gyro RMS', 'range.gyroP95': 'Gyro p95', 'range.gyroMax': 'Gyro max',
    'range.centrifugal': 'Centrifugal p95', 'range.regime': 'Regime', 'range.samples': 'Samples', 'range.duration': 'Range duration',
    'range.rate': 'Actual rate', 'range.windowDuration': 'Window span', 'range.instantA': 'Instant |A|', 'range.instantGyro': 'Instant |gyro|',
    'range.acCurrent': 'a_c current', 'range.covWindow': 'Window coverage', 'range.taSMG': 'taSMG over range', 'range.cumulative': 'Cumulative taSMG',
    'range.origin': 'Cumulative origin', 'range.lever': 'Lever arm r', 'metrics.cumulativeSection': 'Cumulative taSMG and origin',
    'regime.idle': 'Idle', 'regime.single_axis': 'Single-axis', 'regime.dual_axis': 'Dual-axis', 'regime.three_axis': '3-axis',
    'status.figureReady': 'Figure ready.', 'status.reportReady': 'Report package ready.', 'status.staticDemo': 'Static demo preview — run locally for custom figures, CSV import and report generation.',
    'status.generating': 'Rendering figure…', 'status.buildingReport': 'Building report package (figures, metrics, HTML)…',
    'status.onlineImport': 'Import a CSV to generate figures, metrics and report packages online.',
    'status.onlineImported': 'CSV loaded. Generating the figure…',
    'status.imported': 'CSV imported. Generating figure and report package…',
    'status.theoryLoaded': 'Theory CSV loaded.', 'status.theoryRequired': 'Load a theory CSV first.',
    'status.curveRequired': 'Select Measurement, Theory, or both.', 'status.noSession': 'No sessions found. Import a CSV to start.',
    'status.uploaded': 'Uploaded.', 'toast.refreshed': 'Session list refreshed.',
    'error.figure': 'Figure generation failed.', 'error.report': 'Report package generation failed.',
    'error.start': 'Start must be a non-negative number.', 'error.end': 'End must be greater than Start.',
    'error.onlineTooLarge': 'This file is larger than the online limit (about 4 MB). Run the local app for larger logs.',
    'error.onlineUnavailable': 'The online figure service is unavailable. Please try again or run the local app.',
    'online.studioBanner': 'Online mode: import a CSV to generate figures, range metrics and report packages. Files up to about 4 MB are processed by a serverless Python endpoint.',
  },
  zh: {
    'page.title': '图表与报告 · RPM 重力实验平台',
    'header.sub': '图表与报告',
    'nav.home': '首页', 'nav.preflight': 'RPM 实验前预演', 'nav.measure': '惯性测量',
    'title.eyebrow': '离线分析', 'title.h1': '图表与报告',
    'title.lede': '选择任意已记录会话、时间段和坐标范围，导出适合论文的图像或完整报告包。',
    'action.import': '导入 CSV', 'action.refresh': '刷新会话',
    'field.session': '会话', 'field.start': '开始 (s)', 'field.end': '结束 (s)', 'field.origin': '累积起点',
    'origin.range': '所选时间段', 'origin.session': '会话起点',
    'field.figureEyebrow': '图像', 'field.configuration': '配置', 'field.figure': '图像',
    'figure.tasm': '累积 taSMG', 'figure.axes': '三轴加速度与角速度', 'figure.gvt': 'GVT 球面',
    'field.format': '格式', 'field.dpi': 'DPI', 'field.width': '宽度 (in)', 'field.height': '高度 (in)',
    'field.title': '标题（可选）', 'placeholder.title': '自动标题', 'field.legend': '图例', 'field.grid': '网格', 'field.sphere': '球面', 'field.referenceGrid': '参考经纬线',
    'field.background': '背景', 'background.white': '白色', 'background.transparent': '透明',
    'field.lever': '力臂半径 r (m)',
    'field.unit': 'taSMG 单位', 'field.scale': '坐标', 'field.log': '对数',
    'field.yminAuto': 'Y 下限（自动）', 'field.ymaxAuto': 'Y 上限（自动）',
    'curve.actual': '实测', 'curve.theory': '理论', 'curve.loadTheory': '加载理论 CSV',
    'curve.hint': '理论文件可为含 ideal_x_model/ideal_y_model/ideal_z_model 的 ideal.csv，或含时间与 AX/AY/AZ 的 CSV；累积 taSMG 以 g 表示。',
    'field.accelUnit': '加速度单位', 'field.accMin': '加速度下限', 'field.accMax': '加速度上限',
    'field.gyroMin': '角速度下限', 'field.gyroMax': '角速度上限', 'field.elev': '仰角 (°)', 'field.azim': '方位角 (°)',
    'gvt.start': '起点标记', 'gvt.end': '终点标记',
    'gvt.hint': '曲线为红色；起点/终点开关在预览、所有导出与报告包中保持一致。',
    'action.generate': '生成预览', 'action.download': '下载图像',
    'action.report': '生成报告包', 'action.downloadReport': '下载报告包',
    'preview.eyebrow': '预览', 'preview.placeholder': '选择会话并生成图像。图像按所选尺寸与 DPI 渲染；SVG/PDF 保持矢量。',
    'preview.hint': '累积 taSMG 是体坐标系平均加速度矢量的模长。所选时间段从 Start 重新累计；会话起点会保留之前的样本，但只显示所选窗口。',
    'preview.hintAxes': '逐样本显示三轴加速度和角速度。AX/AY/AZ 保留重力，同时提供重力补偿通道；y 轴范围与加速度单位遵循当前配置。',
    'preview.hintGvt': '在所选时间段内绘制机体系重力矢量轨迹。起点/终点标记、相机视角、背景和图层开关都会反映在导出中。',
    'preview.tasm': '累积 taSMG', 'preview.axes': '三轴加速度与角速度', 'preview.gvt': '重力矢量轨迹',
    'meta.rows': '行', 'meta.valid': '有效帧', 'meta.hz': 'Hz', 'meta.seconds': 's',
    'theory.loaded': '理论 CSV 可用', 'theory.absent': '未加载理论 CSV', 'theory.validating': '正在校验理论 CSV…',
    'progress.working': '处理中…', 'progress.uploading': '正在上传 {name}', 'progress.indexing': '正在索引会话…',
    'progress.loading': '正在加载所选 CSV', 'progress.computing': '正在计算 taSMG 与传感器通道',
    'progress.rendering': '正在渲染图像', 'progress.report': '正在渲染报告图',
    'progress.packaging': '正在打包报告', 'progress.done': '完成', 'progress.validating': '正在校验上传文件…',
    'metrics.eyebrow': '区间指标', 'metrics.title': '残余重力引擎',
    'metrics.copy': '区间指标使用与测量模块相同的 RPM 引擎；使用当前开始/结束时间和累积起点；结束窗口为所选区间最后 10 s。',
    'metrics.refresh': '刷新指标', 'metrics.exportCsv': '指标 CSV', 'metrics.exportJson': '指标 JSON',
    'metrics.placeholder': '生成图像或刷新区间指标后，可查看残余重力、覆盖率、角速度与离心指标。',
    'metrics.ready': '区间指标已生成。', 'metrics.failed': '区间指标生成失败。', 'metrics.loading': '正在计算区间指标…',
    'range.section.range': '所选区间', 'range.section.window': '结束 10 s 窗口', 'range.section.instant': '区间末端',
    'range.residual': '残余 ‖mean(A)‖', 'range.residualPct': '残余 / g', 'range.coverage': '区间覆盖率', 'range.meanAbsA': '均值 |A|',
    'range.gyroMean': '角速度均值', 'range.gyroRms': '角速度 RMS', 'range.gyroP95': '角速度 p95', 'range.gyroMax': '角速度最大值',
    'range.centrifugal': '离心 p95', 'range.regime': '运动状态', 'range.samples': '样本数', 'range.duration': '区间时长',
    'range.rate': '实际速率', 'range.windowDuration': '窗口跨度', 'range.instantA': '瞬时 |A|', 'range.instantGyro': '瞬时 |gyro|',
    'range.acCurrent': 'a_c 当前', 'range.covWindow': '窗口覆盖率', 'range.taSMG': '区间 taSMG', 'range.cumulative': '累积 taSMG',
    'range.origin': '累积起点', 'range.lever': '力臂半径 r', 'metrics.cumulativeSection': '累积 taSMG 与起点',
    'regime.idle': '静止', 'regime.single_axis': '单轴', 'regime.dual_axis': '双轴', 'regime.three_axis': '三轴',
    'status.figureReady': '图像已生成。', 'status.reportReady': '报告包已生成。', 'status.staticDemo': '静态演示预览 — 自定义图像、CSV 导入和报告生成请在本地运行。',
    'status.generating': '正在渲染图像…', 'status.buildingReport': '正在生成报告包（图像、指标、HTML）…',
    'status.onlineImport': '导入 CSV 后即可在线生成图像、区间指标和报告包。',
    'status.onlineImported': 'CSV 已载入，正在生成图像…',
    'status.imported': 'CSV 已导入，正在生成图像与报告包…',
    'status.theoryLoaded': '理论 CSV 已加载。', 'status.theoryRequired': '请先加载理论 CSV。',
    'status.curveRequired': '请选择实测、理论，或两者。', 'status.noSession': '暂无会话，请导入 CSV。',
    'status.uploaded': '已上传。', 'toast.refreshed': '会话列表已刷新。',
    'error.figure': '图像生成失败。', 'error.report': '报告包生成失败。',
    'error.start': '开始时间必须为非负数。', 'error.end': '结束时间必须大于开始时间。',
    'error.onlineTooLarge': '文件超过在线限制（约 4 MB）。更大的日志请在本地运行应用。',
    'error.onlineUnavailable': '在线图像服务不可用，请重试或在本地运行应用。',
    'online.studioBanner': '在线模式：导入 CSV 后可生成图像、区间指标和报告包。约 4 MB 以内的文件由无服务器 Python 接口处理。',
  },
};

const state = {
  sessions: [],
  previewUrl: null,
  previewFormat: 'png',
  reportUrl: null,
  theoryAvailable: false,
  theoryName: '',
  lang: 'en',
  busy: false,
  progress: { visible: false, key: '', vars: {}, raw: '', fraction: null, indeterminate: false },
  status: { key: '', vars: {}, text: '', error: false },
  pollTimer: null,
  pollJob: '',
  metrics: null,
  metricsBusy: false,
  metricsSeq: 0,
  metricsStatus: { key: '', vars: {}, text: '', error: false },
  onlineMode: false,
  onlineFile: null,
  onlineSession: null,
  onlineTheoryFile: null,
  generating: false,
  pendingAuto: false,
  autoTimer: null,
  reporting: false,
};

function t(key, vars = {}) {
  const value = STRINGS[state.lang]?.[key] ?? STRINGS.en[key] ?? key;
  return String(value).replace(/\{(\w+)\}/g, (_, name) => (vars[name] === undefined || vars[name] === null ? '' : String(vars[name])));
}

function elText(node, value) {
  if (node && node.textContent !== value) node.textContent = value;
}

function applyI18n() {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
  document.title = t('page.title');
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.dataset.i18n;
    elText(node, t(key));
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    node.setAttribute('placeholder', t(node.dataset.i18nPlaceholder));
  });
  for (const button of document.querySelectorAll('[data-studio-lang]')) {
    button.classList.toggle('is-active', button.dataset.studioLang === state.lang);
  }
  renderStatus();
  renderProgress();
  renderTheoryUi();
  renderSessionMeta();
  updateTypeVisibility();
  previewMeta();
  renderMetrics();
  renderMetricsStatus();
}

function setLanguage(lang) {
  state.lang = lang === 'zh' ? 'zh' : 'en';
  try {
    localStorage.setItem('rpm-lab-lang', state.lang);
    localStorage.setItem('trajviz.lang', state.lang);
    localStorage.setItem('rpm-gravity-lab.locale', state.lang);
  } catch (_) {}
  applyI18n();
}

function readLanguage() {
  try {
    const value = localStorage.getItem('rpm-lab-lang') || localStorage.getItem('trajviz.lang') || localStorage.getItem('rpm-gravity-lab.locale');
    return value === 'zh' ? 'zh' : 'en';
  } catch (_) {
    return 'en';
  }
}

function toast(message) {
  const node = $('toast');
  if (!node) return;
  node.textContent = message;
  node.hidden = false;
  window.clearTimeout(toast._timer);
  toast._timer = window.setTimeout(() => { node.hidden = true; }, 3200);
}

function setStatusKey(key, vars = {}, error = false) {
  state.status = { key, vars, text: '', error };
  renderStatus();
}

function setStatusText(text, error = false) {
  state.status = { key: '', vars: {}, text, error };
  renderStatus();
}

function renderStatus() {
  const node = $('status');
  if (!node) return;
  node.textContent = state.status.key ? t(state.status.key, state.status.vars) : state.status.text;
  node.classList.toggle('error', Boolean(state.status.error));
}

function setProgress({ key = '', vars = {}, raw = '', fraction = null, indeterminate = false } = {}) {
  state.progress = { visible: true, key, vars, raw, fraction, indeterminate };
  renderProgress();
}

function hideProgress() {
  state.progress.visible = false;
  renderProgress();
}

function finishProgress() {
  setProgress({ raw: 'done', fraction: 1 });
  window.setTimeout(() => {
    if (state.progress.raw === 'done' && state.progress.fraction === 1) hideProgress();
  }, 1400);
}

function localizeRawProgress(raw) {
  if (state.lang !== 'zh') return raw;
  if (raw === 'Loading selected CSV') return t('progress.loading');
  if (raw === 'Computing taSMG and sensor channels') return t('progress.computing');
  if (raw === 'Rendering figure') return t('progress.rendering');
  if (raw === 'Packaging report') return t('progress.packaging');
  if (raw === 'done') return t('progress.done');
  if (raw.startsWith('Rendering taSMG-linear')) return '正在渲染报告图 1/4：taSMG（线性）';
  if (raw.startsWith('Rendering taSMG-log')) return '正在渲染报告图 2/4：taSMG（对数）';
  if (raw.startsWith('Rendering axes')) return '正在渲染报告图 3/4：三轴通道';
  if (raw.startsWith('Rendering gvt')) return '正在渲染报告图 4/4：GVT';
  return raw;
}

function renderProgress() {
  const wrap = $('progress-wrap');
  if (!wrap) return;
  wrap.hidden = !state.progress.visible;
  if (!state.progress.visible) return;
  const track = $('progress-track');
  const fill = $('progress-fill');
  const text = $('progress-text');
  let label = state.progress.key ? t(state.progress.key, state.progress.vars) : localizeRawProgress(state.progress.raw);
  const fraction = state.progress.fraction;
  if (fraction !== null && fraction !== undefined) label += ` · ${Math.round(Math.max(0, Math.min(1, Number(fraction))) * 100)}%`;
  elText(text, label);
  if (track && fill) {
    track.classList.toggle('indeterminate', Boolean(state.progress.indeterminate) || fraction === null || fraction === undefined);
    fill.style.width = fraction === null || fraction === undefined ? '' : `${Math.max(0, Math.min(1, Number(fraction))) * 100}%`;
  }
}

function startJobProgress(jobId, initialKey) {
  stopJobProgress();
  state.pollJob = jobId;
  setProgress({ key: initialKey, indeterminate: true });
  if (state.onlineMode) return jobId;
  state.pollTimer = window.setInterval(async () => {
    if (!state.pollJob) return;
    try {
      const response = await fetch(`/api/studio/progress?job_id=${encodeURIComponent(jobId)}`, { cache: 'no-store' });
      if (!response.ok) return;
      const payload = await response.json();
      if (payload?.message) {
        setProgress({ raw: payload.message, fraction: payload.fraction, indeterminate: payload.fraction === null || payload.fraction === undefined });
      }
    } catch (_) {
      /* transient polling failure */
    }
  }, 250);
  return jobId;
}

function stopJobProgress() {
  state.pollJob = '';
  if (state.pollTimer) {
    window.clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

function newJobId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `job-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function numberOrNull(id) {
  const raw = $(id).value.trim();
  if (raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function currentSession() {
  return state.sessions.find((session) => session.id === $('session').value) || null;
}

function renderSessionMeta() {
  const node = $('session-meta');
  if (!node) return;
  const session = currentSession();
  if (!session) {
    node.textContent = t('status.noSession');
    return;
  }
  node.innerHTML = [
    `<span><strong>${session.rows ? Number(session.rows).toLocaleString() : '—'}</strong> ${t('meta.rows')}</span>`,
    `<span><strong>${Number(session.valid_frames || 0).toLocaleString()}</strong> ${t('meta.valid')}</span>`,
    `<span><strong>${Number(session.rate_hz || 0).toFixed(2)}</strong> ${t('meta.hz')}</span>`,
    `<span><strong>${Number(session.duration_s || 0).toFixed(2)}</strong> ${t('meta.seconds')}</span>`,
    session.rel_dir ? `<span>${session.rel_dir}</span>` : '',
  ].join('');
}

function syncRangeFromSession() {
  const session = currentSession();
  if (!session) return;
  const duration = Number(session.duration_s || 0);
  $('start').value = '0';
  $('end').value = duration > 0 ? duration.toFixed(3) : '';
  renderSessionMeta();
}

function renderTheoryUi() {
  const checkbox = $('curve-theory');
  const status = $('theory-status');
  if (!checkbox || !status) return;
  checkbox.disabled = !state.theoryAvailable;
  if (!state.theoryAvailable) checkbox.checked = false;
  status.textContent = state.theoryAvailable ? t('theory.loaded') : t('theory.absent');
}

function updateTypeVisibility() {
  const type = $('type').value;
  const gridCheck = $('grid-check');
  if (gridCheck) gridCheck.hidden = type === 'gvt';
  document.querySelectorAll('.type-controls').forEach((node) => {
    node.classList.toggle('active', node.dataset.for === type);
  });
  const titles = { taSMG: t('preview.tasm'), axes: t('preview.axes'), gvt: t('preview.gvt') };
  const title = $('preview-title');
  if (title) title.textContent = titles[type] || titles.taSMG;
  const hints = { taSMG: t('preview.hint'), axes: t('preview.hintAxes'), gvt: t('preview.hintGvt') };
  const hint = $('preview-hint');
  if (hint) hint.textContent = hints[type] || hints.taSMG;
}

function previewMeta() {
  const node = $('preview-meta');
  if (!node) return;
  if (!state.previewUrl) { node.textContent = ''; return; }
  const specFormat = state.previewFormat.toUpperCase();
  node.textContent = `${specFormat} · ${numberOrNull('dpi') ?? 300} DPI`;
}


function formatMetricNumber(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return number.toFixed(digits);
}

function setMetricsStatusKey(key, vars = {}, error = false) {
  state.metricsStatus = { key, vars, text: '', error };
  renderMetricsStatus();
}

function setMetricsStatusText(text, error = true) {
  state.metricsStatus = { key: '', vars: {}, text, error };
  renderMetricsStatus();
}

function renderMetricsStatus() {
  const node = $('metrics-status');
  if (!node) return;
  const status = state.metricsStatus || {};
  node.textContent = status.key ? t(status.key, status.vars) : (status.text || '');
  node.classList.toggle('error', Boolean(status.error));
}

function escapeMetricsHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function metricValueText(key, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'regime') return t(`regime.${String(value)}`);
  if (key === 'samples' || key === 'window.samples') return Number(value).toLocaleString();
  if (key === 'residual_g_ratio') return `${formatMetricNumber(Number(value) * 100, 2)}`;
  if (key === 'coverage_pct') return `${formatMetricNumber(value, 2)}`;
  if (['residual_g_norm', 'abs_A_mean', 'centrifugal_p95_mps2', 'a_c_current_mps2', 'abs_A'].includes(key)) return formatMetricNumber(value, 3);
  if (['gyro_mean_dps', 'gyro_rms_dps', 'gyro_p95_dps', 'gyro_max_dps', 'abs_gyro'].includes(key)) return formatMetricNumber(value, 2);
  if (key === 'duration_s' || key === 'window_s') return formatMetricNumber(value, 2);
  if (key === 'rate_actual_hz') return formatMetricNumber(value, 2);
  if (key === 'taSMG_range_g' || key === 'taSMG_cumulative_g') return formatMetricNumber(value, 5);
  return escapeMetricsHtml(value);
}

function metricsTile(label, value, unit = '') {
  return `<div class="metric"><span>${escapeMetricsHtml(label)}</span><strong>${escapeMetricsHtml(value)}</strong>${unit ? `<small>${escapeMetricsHtml(unit)}</small>` : ''}</div>`;
}

function metricsSection(title, tiles) {
  if (!tiles.length) return '';
  return `<div class="metrics-section"><h3>${escapeMetricsHtml(title)}</h3><div class="metric-grid">${tiles.join('')}</div></div>`;
}

function renderMetrics() {
  const content = $('metrics-content');
  if (!content) return;
  const m = state.metrics;
  if (!m) {
    content.innerHTML = `<p class="placeholder">${escapeMetricsHtml(t('metrics.placeholder'))}</p>`;
    $('metrics-csv').disabled = true;
    $('metrics-json').disabled = true;
    return;
  }
  const range = m.range || {};
  const windowData = m.window || {};
  const instant = m.instant || {};
  const rangeTiles = [
    metricsTile(t('range.residual'), metricValueText('residual_g_norm', range.residual_g_norm), 'm/s²'),
    metricsTile(t('range.residualPct'), metricValueText('residual_g_ratio', range.residual_g_ratio), '%g'),
    metricsTile(t('range.coverage'), metricValueText('coverage_pct', range.coverage_pct), '%'),
    metricsTile(t('range.meanAbsA'), metricValueText('abs_A_mean', range.abs_A_mean), 'm/s²'),
    metricsTile(t('range.gyroMean'), metricValueText('gyro_mean_dps', range.gyro_mean_dps), '°/s'),
    metricsTile(t('range.gyroRms'), metricValueText('gyro_rms_dps', range.gyro_rms_dps), '°/s'),
    metricsTile(t('range.gyroP95'), metricValueText('gyro_p95_dps', range.gyro_p95_dps), '°/s'),
    metricsTile(t('range.gyroMax'), metricValueText('gyro_max_dps', range.gyro_max_dps), '°/s'),
    metricsTile(t('range.centrifugal'), metricValueText('centrifugal_p95_mps2', range.centrifugal_p95_mps2), 'm/s²'),
    metricsTile(t('range.regime'), metricValueText('regime', range.regime)),
    metricsTile(t('range.samples'), metricValueText('samples', range.samples)),
    metricsTile(t('range.duration'), metricValueText('duration_s', range.duration_s), 's'),
    metricsTile(t('range.rate'), metricValueText('rate_actual_hz', m.rate_actual_hz), 'Hz'),
  ];
  const windowTiles = [
    metricsTile(t('range.residual'), metricValueText('residual_g_norm', windowData.residual_g_norm), 'm/s²'),
    metricsTile(t('range.residualPct'), metricValueText('residual_g_ratio', windowData.residual_g_ratio), '%g'),
    metricsTile(t('range.covWindow'), metricValueText('coverage_pct', windowData.coverage_pct), '%'),
    metricsTile(t('range.gyroMean'), metricValueText('gyro_mean_dps', windowData.gyro_mean_dps), '°/s'),
    metricsTile(t('range.gyroP95'), metricValueText('gyro_p95_dps', windowData.gyro_p95_dps), '°/s'),
    metricsTile(t('range.gyroMax'), metricValueText('gyro_max_dps', windowData.gyro_max_dps), '°/s'),
    metricsTile(t('range.centrifugal'), metricValueText('centrifugal_p95_mps2', windowData.centrifugal_p95_mps2), 'm/s²'),
    metricsTile(t('range.windowDuration'), metricValueText('window_s', windowData.window_s), 's'),
    metricsTile(t('range.samples'), metricValueText('samples', windowData.samples)),
    metricsTile(t('range.meanAbsA'), metricValueText('abs_A_mean', windowData.abs_A_mean), 'm/s²'),
  ];
  const instantTiles = [
    metricsTile(t('range.instantA'), metricValueText('abs_A', instant.abs_A), 'm/s²'),
    metricsTile(t('range.instantGyro'), metricValueText('abs_gyro', instant.abs_gyro), '°/s'),
    metricsTile(t('range.acCurrent'), metricValueText('a_c_current_mps2', instant.a_c_current_mps2), 'm/s²'),
  ];
  const cumulativeTiles = [
    metricsTile(t('range.taSMG'), metricValueText('taSMG_range_g', m.taSMG_range_g), 'g'),
    metricsTile(t('range.cumulative'), metricValueText('taSMG_cumulative_g', m.taSMG_cumulative_g), 'g'),
    metricsTile(t('range.origin'), t(m.cumulative_origin === 'session' ? 'origin.session' : 'origin.range')),
    metricsTile(t('range.lever'), metricValueText('lever_arm_m', m.lever_arm_m), 'm'),
  ];
  content.innerHTML = [
    metricsSection(t('range.section.range'), rangeTiles),
    metricsSection(t('range.section.window'), windowTiles),
    metricsSection(t('range.section.instant'), instantTiles),
    metricsSection(t('metrics.cumulativeSection'), cumulativeTiles),
  ].join('');
  $('metrics-csv').disabled = false;
  $('metrics-json').disabled = false;
}

function metricsFlatRows(metrics) {
  const units = {
    start_s: 's', end_s: 's', duration_s: 's', lever_arm_m: 'm', rate_actual_hz: 'Hz',
    taSMG_range_g: 'g', taSMG_cumulative_g: 'g', taSMG_range_mps2: 'm/s²', taSMG_cumulative_mps2: 'm/s²',
    residual_g_norm: 'm/s²', residual_g_ratio: 'g/g', coverage_pct: '%', abs_A_mean: 'm/s²',
    gyro_mean_dps: '°/s', gyro_rms_dps: '°/s', gyro_p95_dps: '°/s', gyro_max_dps: '°/s',
    centrifugal_p95_mps2: 'm/s²', samples: '', window_s: 's', abs_A: 'm/s²', abs_gyro: '°/s', a_c_current_mps2: 'm/s²',
  };
  const rows = [];
  const add = (section, key, value, unit = '') => {
    if (value !== null && typeof value === 'object') value = JSON.stringify(value);
    rows.push([section, key, value === null || value === undefined ? '' : value, unit]);
  };
  for (const key of ['start_s', 'end_s', 'duration_s', 'lever_arm_m', 'samples', 'rate_actual_hz', 'cumulative_origin', 'taSMG_range_mps2', 'taSMG_range_g', 'taSMG_cumulative_mps2', 'taSMG_cumulative_g']) {
    add('meta', key, metrics[key], units[key] || '');
  }
  for (const section of ['range', 'window', 'instant']) {
    for (const [key, value] of Object.entries(metrics[section] || {})) {
      add(section, key, value, units[key] || '');
    }
  }
  return rows;
}

function metricsCsv(metrics) {
  const escape = (value) => {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [['section', 'metric', 'value', 'unit'], ...metricsFlatRows(metrics)]
    .map((row) => row.map(escape).join(','))
    .join('\n') + '\n';
}

function metricsExportBase() {
  const parts = $('session').value.split('/').filter(Boolean);
  const session = parts.length > 1 ? parts[parts.length - 2] : (parts[0] || 'session');
  return `rpm-range-${session.replace(/[^A-Za-z0-9._-]+/g, '_')}-${Number($('start').value || 0).toFixed(1)}-${Number($('end').value || 0).toFixed(1)}`;
}

function exportMetricsCsv() {
  if (!state.metrics) return;
  downloadBlob(new Blob([metricsCsv(state.metrics)], { type: 'text/csv;charset=utf-8' }), `${metricsExportBase()}.csv`);
}

function exportMetricsJson() {
  if (!state.metrics) return;
  downloadBlob(new Blob([JSON.stringify(state.metrics, null, 2)], { type: 'application/json;charset=utf-8' }), `${metricsExportBase()}.json`);
}

function invalidateMetrics() {
  if (state.metricsBusy) {
    state.metricsSeq += 1;
    state.metricsBusy = false;
    stopJobProgress();
    hideProgress();
  }
  state.metrics = null;
  state.metricsStatus = { key: '', vars: {}, text: '', error: false };
  renderMetrics();
  renderMetricsStatus();
}

async function loadMetrics({ silent = false } = {}) {
  const sessionId = $('session').value;
  if (!sessionId) {
    setMetricsStatusKey('status.noSession', {}, true);
    return;
  }
  if (state.metricsBusy) return;
  const seq = ++state.metricsSeq;
  state.metricsBusy = true;
  let succeeded = false;
  const jobId = newJobId();
  if (!silent) {
    setMetricsStatusKey('metrics.loading');
    startJobProgress(jobId, 'metrics.loading');
  }
  try {
    const spec = currentSpec($('type').value);
    let response;
    if (state.onlineMode) {
      response = await onlinePost('metrics', spec);
    } else {
      response = await fetch('/api/studio/metrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, job_id: jobId, ...spec }),
      });
      if (!response.ok) {
        let message = `HTTP ${response.status}`;
        try { message = (await response.json()).error || message; } catch (_) {}
        throw new Error(message);
      }
    }
    const metrics = await response.json();
    if (seq !== state.metricsSeq) return;
    state.metrics = metrics;
    succeeded = true;
    setMetricsStatusKey('metrics.ready');
    renderMetrics();
  } catch (error) {
    if (seq !== state.metricsSeq) return;
    setMetricsStatusText(`${t('metrics.failed')} ${error?.message || ''}`.trim());
    if (!silent) setStatusText(error?.message || String(error), true);
  } finally {
    if (seq === state.metricsSeq) {
      state.metricsBusy = false;
      if (!silent) {
        stopJobProgress();
        if (succeeded) finishProgress();
        else hideProgress();
      }
    }
  }
}

function currentSpec(type) {
  const spec = {
    type,
    format: $('format').value,
    dpi: numberOrNull('dpi') ?? 300,
    width: numberOrNull('width') ?? 7.2,
    height: numberOrNull('height') ?? 4,
    title: $('title').value.trim(),
    legend: $('legend').checked,
    grid: $('grid').checked,
    background: $('background').value,
    show_actual: $('curve-actual').checked,
    show_theory: $('curve-theory').checked && state.theoryAvailable,
    show_start: $('show-start').checked,
    show_end: $('show-end').checked,
    start_s: numberOrNull('start') ?? 0,
    end_s: numberOrNull('end'),
    cumulative_origin: $('origin').value,
    lever_arm: numberOrNull('lever-arm') ?? 0.10,
  };
  if (state.onlineMode && state.onlineSession) spec.rate_hz = Number(state.onlineSession.rate_hz) || 100;
  if (type === 'taSMG') {
    spec.unit = $('unit').value;
    spec.log = $('ta-log').checked;
    spec.ymin = numberOrNull('ta-ymin');
    spec.ymax = numberOrNull('ta-ymax');
  } else if (type === 'axes') {
    spec.accel_unit = $('accel-unit').value;
    spec.accel_ymin = numberOrNull('acc-min');
    spec.accel_ymax = numberOrNull('acc-max');
    spec.gyro_ymin = numberOrNull('gyro-min');
    spec.gyro_ymax = numberOrNull('gyro-max');
  } else if (type === 'gvt') {
    spec.sphere_fill = $('gvt-sphere').value;
    spec.reference_grid = $('gvt-reference-grid').checked;
    spec.elev = numberOrNull('elev') ?? 22;
    spec.azim = numberOrNull('azim') ?? 62;
    spec.xmin = numberOrNull('xmin');
    spec.xmax = numberOrNull('xmax');
    spec.ymin = numberOrNull('ymin');
    spec.ymax = numberOrNull('ymax');
    spec.zmin = numberOrNull('zmin');
    spec.zmax = numberOrNull('zmax');
    spec.width = spec.height;
  }
  return spec;
}

function validateRange() {
  const start = Number($('start').value);
  const end = Number($('end').value);
  if (!Number.isFinite(start) || start < 0) return t('error.start');
  if (!Number.isFinite(end) || end <= start) return t('error.end');
  if (!$('session').value) return t('status.noSession');
  if (!$('curve-actual').checked && !$('curve-theory').checked) return t('status.curveRequired');
  if ($('curve-theory').checked && !state.theoryAvailable) return t('status.theoryRequired');
  return null;
}

function clearPreview() {
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = null;
  $('download').disabled = true;
  $('preview-frame').innerHTML = `<p class="placeholder">${t('preview.placeholder')}</p>`;
  $('preview-meta').textContent = '';
}

function setPreviewBlob(blob, format, background) {
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = URL.createObjectURL(blob);
  state.previewFormat = format;
  const frame = $('preview-frame');
  frame.classList.toggle('is-transparent', background === 'transparent');
  frame.innerHTML = '';
  if (format === 'pdf') {
    const object = document.createElement('iframe');
    object.src = state.previewUrl;
    object.title = t('preview.eyebrow');
    frame.appendChild(object);
  } else {
    const img = document.createElement('img');
    img.src = state.previewUrl;
    img.alt = t('preview.eyebrow');
    frame.appendChild(img);
  }
  $('download').disabled = false;
  previewMeta();
}

async function refreshSessions(selected = null) {
  const response = await fetch('/api/sessions', { cache: 'no-store' });
  if (!response.ok) throw new Error(`Cannot load sessions (${response.status})`);
  const payload = await response.json();
  state.sessions = payload.sessions || [];
  const select = $('session');
  select.innerHTML = state.sessions.map((session) => `<option value="${session.id}">${session.label || session.id}</option>`).join('');
  const wanted = selected || select.dataset.initial || '';
  if (wanted && state.sessions.some((session) => session.id === wanted)) select.value = wanted;
  if (!state.sessions.length) {
    $('session-meta').textContent = t('status.noSession');
    state.theoryAvailable = false;
    renderTheoryUi();
  } else {
    syncRangeFromSession();
    await checkTheoryAvailability();
  }
}

async function checkTheoryAvailability() {
  if (state.onlineMode) {
    state.theoryAvailable = Boolean(state.onlineTheoryFile);
    renderTheoryUi();
    return;
  }
  const session = currentSession();
  state.theoryAvailable = false;
  if (session) {
    try {
      const response = await fetch(`/api/studio/theory?session_id=${encodeURIComponent(session.id)}`, { cache: 'no-store' });
      if (response.ok) {
        const payload = await response.json();
        state.theoryAvailable = Boolean(payload?.available);
      }
    } catch (_) {
      state.theoryAvailable = false;
    }
  }
  renderTheoryUi();
}

function canAutoGenerate() {
  return Boolean($('session').value) && (!state.onlineMode || Boolean(state.onlineFile));
}

function scheduleAutoGenerate(delay = state.onlineMode ? 700 : 450) {
  if (!canAutoGenerate()) return;
  if (state.reporting) {
    state.pendingAuto = true;
    return;
  }
  if (state.autoTimer) window.clearTimeout(state.autoTimer);
  state.autoTimer = window.setTimeout(() => {
    state.autoTimer = null;
    if (state.generating || state.reporting) {
      state.pendingAuto = true;
      return;
    }
    generate({ auto: true });
  }, delay);
}

async function generate({ auto = false } = {}) {
  if (state.generating || state.reporting) {
    state.pendingAuto = true;
    return;
  }
  const error = validateRange();
  if (error) { setStatusText(error, true); return; }
  state.generating = true;
  const spec = currentSpec($('type').value);
  const sessionId = $('session').value;
  const jobId = newJobId();
  $('generate').disabled = true;
  setStatusKey('status.generating');
  startJobProgress(jobId, 'progress.working');
  try {
    let response;
    if (state.onlineMode) {
      response = await onlinePost('figure', spec);
    } else {
      response = await fetch('/api/studio/figure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, job_id: jobId, ...spec }),
      });
      if (!response.ok) {
        let message = `Figure failed (${response.status})`;
        try { message = (await response.json()).error || message; } catch (_) {}
        throw new Error(message);
      }
    }
    const blob = await response.blob();
    setPreviewBlob(blob, spec.format, spec.background);
    stopJobProgress();
    finishProgress();
    setStatusKey('status.figureReady');
    await loadMetrics({ silent: true });
  } catch (err) {
    stopJobProgress();
    setStatusText(err.message || String(err), true);
  } finally {
    state.generating = false;
    $('generate').disabled = false;
    if (state.pendingAuto) {
      state.pendingAuto = false;
      scheduleAutoGenerate(80);
    }
  }
}

function downloadBlob(urlOrBlob, filename) {
  const isBlob = typeof Blob !== 'undefined' && urlOrBlob instanceof Blob;
  const url = isBlob ? URL.createObjectURL(urlOrBlob) : urlOrBlob;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (isBlob) window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadFigure() {
  if (!state.previewUrl) return;
  downloadBlob(state.previewUrl, `rpm-${$('type').value}-${$('session').value.split('/').pop() || 'session'}-${Number($('start').value).toFixed(1)}-${Number($('end').value).toFixed(1)}.${state.previewFormat}`);
}

async function buildReport() {
  if (state.autoTimer) { window.clearTimeout(state.autoTimer); state.autoTimer = null; }
  const error = validateRange();
  if (error) { setStatusText(error, true); return; }
  state.reporting = true;
  const spec = currentSpec($('type').value);
  const sessionId = $('session').value;
  const jobId = newJobId();
  $('report').disabled = true;
  setStatusKey('status.buildingReport');
  startJobProgress(jobId, 'progress.working');
  try {
    let response;
    if (state.onlineMode) {
      response = await onlinePost('report', spec);
    } else {
      response = await fetch('/api/studio/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, job_id: jobId, ...spec }),
      });
      if (!response.ok) {
        let message = `Report failed (${response.status})`;
        try { message = (await response.json()).error || message; } catch (_) {}
        throw new Error(message);
      }
    }
    const blob = await response.blob();
    if (state.reportUrl) URL.revokeObjectURL(state.reportUrl);
    state.reportUrl = URL.createObjectURL(blob);
    $('report-download').disabled = false;
    stopJobProgress();
    finishProgress();
    setStatusKey('status.reportReady');
    await loadMetrics({ silent: true });
    toast(t('status.reportReady'));
  } catch (err) {
    stopJobProgress();
    setStatusText(err.message || String(err), true);
  } finally {
    state.reporting = false;
    $('report').disabled = false;
    if (state.pendingAuto) {
      state.pendingAuto = false;
      scheduleAutoGenerate(80);
    }
  }
}

function downloadReport() {
  if (state.reportUrl) downloadBlob(state.reportUrl, `rpm-report-${$('session').value.split('/').pop() || 'session'}.zip`);
}

function uploadWithProgress(url, file, labelKey) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', url);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      setProgress({ key: labelKey, vars: { name: file.name }, fraction: event.loaded / event.total });
    };
    request.onerror = () => reject(new Error('Upload failed'));
    request.onload = () => {
      let payload = {};
      try { payload = JSON.parse(request.responseText || '{}'); } catch (_) {}
      if (request.status >= 200 && request.status < 300) resolve(payload);
      else reject(new Error(payload.error || `HTTP ${request.status}`));
    };
    request.send(file);
  });
}

async function importFile(file) {
  if (state.onlineMode) {
    await importOnlineFile(file);
    return;
  }
  const query = new URLSearchParams({ filename: file.name });
  setProgress({ key: 'progress.uploading', vars: { name: file.name }, fraction: 0 });
  const payload = await uploadWithProgress(`/api/import?${query}`, file, 'progress.uploading');
  setProgress({ key: 'progress.indexing', indeterminate: true });
  await refreshSessions(payload.session_id);
  history.replaceState(null, '', `?session=${encodeURIComponent(payload.session_id)}&auto=1`);
  setStatusKey('status.imported');
  await generate();
  await buildReport();
}

async function loadTheoryFile(file) {
  if (!file) return;
  if (state.onlineMode) {
    if (!state.onlineFile) { setStatusKey('status.noSession', {}, true); return; }
    if (state.onlineFile.size + file.size > ONLINE_MAX_BYTES) throw new Error(t('error.onlineTooLarge'));
    state.onlineTheoryFile = file;
    state.theoryAvailable = true;
    state.theoryName = file.name || '';
    state.onlineSession = { ...state.onlineSession, theory: true };
    $('curve-theory').checked = true;
    renderTheoryUi();
    setStatusKey('status.theoryLoaded');
    await generate();
    return;
  }
  const sessionId = $('session').value;
  if (!sessionId) { setStatusKey('status.noSession', {}, true); return; }
  const query = new URLSearchParams({ session_id: sessionId });
  setProgress({ key: 'progress.validating', indeterminate: true });
  await uploadWithProgress(`/api/studio/theory?${query}`, file, 'progress.uploading');
  setProgress({ key: 'progress.validating', indeterminate: true });
  await checkTheoryAvailability();
  if (!state.theoryAvailable) throw new Error(t('error.figure'));
  $('curve-theory').checked = true;
  setStatusKey('status.theoryLoaded');
  finishProgress();
  await generate();
}

async function probeBackend() {
  try {
    const response = await fetch('/api/health', { cache: 'no-store' });
    if (!response.ok) return false;
    if (!(response.headers.get('content-type') || '').includes('application/json')) return false;
    const payload = await response.json();
    return Boolean(payload?.ok);
  } catch {
    return false;
  }
}


const ONLINE_MAX_BYTES = 4 * 1024 * 1024

async function onlineInfo(file) {
  if (file.size > ONLINE_MAX_BYTES) throw new Error(t('error.onlineTooLarge'))
  const form = new FormData()
  form.append('csv', file, file.name || 'recording.csv')
  let response
  try {
    response = await fetch('/api/studio_online?action=info', { method: 'POST', body: form, cache: 'no-store' })
  } catch (_) {
    throw new Error(t('error.onlineUnavailable'))
  }
  if (!response.ok) {
    let message = `HTTP ${response.status}`
    try { message = (await response.json()).error || message } catch (_) {}
    if (response.status === 404) message = t('error.onlineUnavailable')
    throw new Error(message)
  }
  return response.json()
}

async function onlinePost(action, spec) {
  if (!state.onlineFile) throw new Error(t('status.noSession'))
  const total = state.onlineFile.size + (state.onlineTheoryFile?.size || 0)
  if (total > ONLINE_MAX_BYTES) throw new Error(t('error.onlineTooLarge'))
  const form = new FormData()
  form.append('spec', JSON.stringify(spec))
  form.append('csv', state.onlineFile, state.onlineFile.name || 'recording.csv')
  if (state.onlineTheoryFile) form.append('theory', state.onlineTheoryFile, state.onlineTheoryFile.name || 'theory.csv')
  let response
  try {
    response = await fetch(`/api/studio_online?action=${encodeURIComponent(action)}`, { method: 'POST', body: form, cache: 'no-store' })
  } catch (_) {
    throw new Error(t('error.onlineUnavailable'))
  }
  if (!response.ok) {
    let message = `HTTP ${response.status}`
    try { message = (await response.json()).error || message } catch (_) {}
    if (response.status === 404) message = t('error.onlineUnavailable')
    throw new Error(message)
  }
  return response
}

function enableOnlineFigureControls() {
  for (const id of ['start', 'end', 'generate', 'report', 'metrics-refresh', 'theory-file']) {
    const node = $(id)
    if (node) node.disabled = false
  }
  $('curve-actual').checked = true
  renderTheoryUi()
}

async function importOnlineFile(file) {
  if (!file) return
  if (file.size > ONLINE_MAX_BYTES) throw new Error(t('error.onlineTooLarge'))
  state.onlineTheoryFile = null
  state.theoryAvailable = false
  state.theoryName = ''
  renderTheoryUi()
  setProgress({ key: 'progress.validating', indeterminate: true })
  const info = await onlineInfo(file)
  const session = {
    id: 'online',
    label: file.name || 'recording.csv',
    rows: info.rows,
    valid_frames: info.valid_frames,
    invalid_frames: info.invalid_frames,
    rate_hz: info.rate_hz,
    duration_s: info.duration_s,
    rel_dir: file.name || 'online',
  }
  state.onlineFile = file
  state.onlineSession = session
  state.sessions = [session]
  state.selectedSessionId = 'online'
  state.defaultSessionId = 'online'
  $('session').innerHTML = `<option value="online">${session.label}</option>`
  $('session').value = 'online'
  $('session').disabled = true
  syncRangeFromSession()
  enableOnlineFigureControls()
  invalidateMetrics()
  setStatusKey('status.onlineImported')
  await generate()
}

async function setupOnlineMode() {
  state.onlineMode = true
  state.onlineFile = null
  state.onlineSession = null
  state.onlineTheoryFile = null
  state.theoryAvailable = false
  state.theoryName = ''
  state.sessions = []
  state.selectedSessionId = null
  state.defaultSessionId = null
  if ($('studio-online-banner')) $('studio-online-banner').hidden = false
  setStatusKey('status.onlineImport')
  $('session').innerHTML = ''
  $('session').disabled = true
  $('refresh').hidden = true
  $('start').value = '0'
  $('end').value = ''
  for (const id of ['refresh', 'session', 'start', 'end', 'generate', 'report', 'metrics-refresh', 'theory-file', 'curve-theory']) {
    const node = $(id)
    if (node) node.disabled = true
  }
  $('report-download').disabled = true
  clearPreview()
  invalidateMetrics()
  renderTheoryUi()
  renderSessionMeta()
}

async function boot() {
  state.lang = readLanguage();
  applyI18n();
  updateTypeVisibility();
  if (!(await probeBackend())) {
    await setupOnlineMode();
    return;
  }
  const query = new URLSearchParams(location.search);
  const initial = query.get('session') || '';
  $('session').dataset.initial = initial;
  try {
    await refreshSessions(initial || null);
  } catch (err) {
    setStatusText(err.message || String(err), true);
    return;
  }
  if (!$('session').value) {
    setStatusKey('status.noSession');
    return;
  }
  const auto = query.get('auto') === '1';
  if (auto) {
    await generate();
    await buildReport();
  }
}

// Events
for (const button of document.querySelectorAll('[data-studio-lang]')) {
  button.addEventListener('click', () => setLanguage(button.dataset.studioLang));
}
$('refresh').addEventListener('click', async () => {
  try {
    await refreshSessions($('session').value);
    toast(t('toast.refreshed'));
  } catch (err) {
    setStatusText(err.message || String(err), true);
  }
});
$('session').addEventListener('change', async () => {
  invalidateMetrics();
  syncRangeFromSession();
  await checkTheoryAvailability();
  updateTypeVisibility();
  scheduleAutoGenerate(120);
});
$('type').addEventListener('change', () => {
  updateTypeVisibility();
  scheduleAutoGenerate();
});
$('metrics-refresh').addEventListener('click', () => loadMetrics());
$('metrics-csv').addEventListener('click', exportMetricsCsv);
$('metrics-json').addEventListener('click', exportMetricsJson);
for (const id of ['start', 'end', 'origin', 'lever-arm']) {
  $(id).addEventListener('input', invalidateMetrics);
  $(id).addEventListener('change', invalidateMetrics);
}
$('generate').addEventListener('click', () => {
  if (state.autoTimer) { window.clearTimeout(state.autoTimer); state.autoTimer = null; }
  state.pendingAuto = false;
  generate();
});
$('download').addEventListener('click', downloadFigure);
$('report').addEventListener('click', () => {
  if (state.autoTimer) { window.clearTimeout(state.autoTimer); state.autoTimer = null; }
  state.pendingAuto = false;
  buildReport();
});
$('report-download').addEventListener('click', downloadReport);
$('import-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    await importFile(file);
  } catch (err) {
    hideProgress();
    setStatusText(err.message || String(err), true);
  }
});
$('theory-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    await loadTheoryFile(file);
  } catch (err) {
    hideProgress();
    setStatusText(err.message || String(err), true);
  }
});
const AUTO_IDS = [
  'type', 'format', 'dpi', 'width', 'height', 'title', 'legend', 'grid', 'background',
  'lever-arm', 'unit', 'ta-log', 'ta-ymin', 'ta-ymax', 'curve-actual', 'curve-theory',
  'accel-unit', 'acc-min', 'acc-max', 'gyro-min', 'gyro-max', 'elev', 'azim',
  'xmin', 'xmax', 'ymin', 'ymax', 'zmin', 'zmax', 'show-start', 'show-end',
  'start', 'end', 'origin',
];
for (const id of AUTO_IDS) {
  const node = $(id);
  if (!node) continue;
  const refresh = () => scheduleAutoGenerate();
  node.addEventListener('input', refresh);
  node.addEventListener('change', refresh);
}
boot();
