import { applyStaticTranslations, currentLanguageLabel, getLanguage, setLanguage, t } from './i18n.js';
import { TelemetryChart } from './chart.js';
import { CumulativeSmgChart } from './smg-chart.js';
import { ObservatoryScene } from './scene.js';

const GRAVITY = 9.80665;
const MAX_PENDING_FRAMES = 4800;
const DRAW_INTERVAL_MS = 1000 / 60;
const DEFAULT_RADIUS = 0.1;
const DEFAULT_SEGMENT_S = 30;
const DEFAULT_CHART_WINDOW_S = 60;
const LANGUAGE_KEY = 'trajviz.lang';
const RADIUS_KEY = 'trajviz.radius';

const LIVE_STATUS_KIND = {
  idle: 'idle',
  disabled: 'idle',
  scanning: 'scan',
  connecting: 'scan',
  connected: 'scan',
  streaming: 'live',
  reconnecting: 'warn',
  busy: 'warn',
  error: 'error',
  unavailable: 'error',
  stopped: 'idle',
};

const REPLAY_STATUS_KIND = {
  starting: 'replay',
  seeking: 'replay',
  playing: 'replay',
  ended: 'done',
  stopped: 'done',
  error: 'error',
  empty: 'idle',
};

const els = {};
let scene = null;
let chart = null;
let smgChart = null;

const state = {
  engine: 'rpm',
  sourceMode: null,
  sourceCode: null,
  eventSource: null,
  sessions: [],
  defaultSessionId: null,
  selectedSessionId: null,
  sessionsLoaded: false,
  sessionsError: null,
  sessionsPromise: null,
  speed: 1,
  replaySeekOffset: 0,
  replaySeeking: false,
  replaySeekTarget: 0,
  replayRel: 0,
  replayDragging: false,
  replayDragValue: 0,
  allowAutoFallback: true,
  pendingAutoFallback: false,
  sourceSwitchSeq: 0,
  lastState: null,
  pipeline: null,
  lastRaw: null,
  latestFrame: null,
  queue: [],
  queuedEpoch: null,
  clientDropped: 0,
  frameEpoch: null,
  hasFrames: false,
  replayDone: false,
  replayHelloSeen: false,
  replayInfo: null,
  sceneFailed: false,
  follow: true,
  fpsFrames: 0,
  fpsStart: performance.now(),
  lastDraw: 0,
  radius: loadRadius(),
  rangeMetrics: null,
  rangeSessionId: null,
  rangeBusy: false,
  rangeSeq: 0,
  rangeJobId: '',
  rangePollTimer: null,
  rangeStatus: { key: 'range.status.idle', vars: {}, text: '', error: false },
  backendAvailable: null,
  demoData: null,
  demoTimer: null,
  demoStart: 0,
  demoFrameIndex: 0,
  demoStateIndex: 0,
  chartWindow: DEFAULT_CHART_WINDOW_S,
  inspection: { mode: '3d', single: 'x', dual: 'xy' },
  reportOpen: false,
  reportSegment: DEFAULT_SEGMENT_S,
  reportRows: [],
  reportSnapshots: [],
  reportLoading: false,
  reportError: null,
  reportErrors: [],
  reportGeneratedAt: null,
  reportLoadedFor: null,
  reportRequestSeq: 0,
  reportSnapshotSeq: 0,
  toastTimer: null,
  dropTimer: null,
  language: 'en',
  smg: { sum: [0, 0, 0], count: 0, log: false },
  sphereBackground: loadSphereBackground(),
  rpmSphereFill: 'white',
  rpmReferenceGrid: true,
  rpmShowGvt: true,
  rpmShowHeatmap: false,
  rpmShowCurrentVector: true,
  rpmShowCumulativeVector: true,
  recorder: null,
};

const CSV_FIELDS = [
  'frame_idx', 'host_iso', 't_mono_s', 'dev_ms', 'ctl_hex', 'pkt_len', 'tail_len',
  'aX', 'aY', 'aZ', 'AX', 'AY', 'AZ', 'gX', 'gY', 'gZ',
  'mX', 'mY', 'mZ', 'temp_c', 'pressure', 'height',
  'q_w', 'q_x', 'q_y', 'q_z', 'angleX', 'angleY', 'angleZ',
  'offsetX', 'offsetY', 'offsetZ', 'steps', 'walking', 'running', 'biking', 'driving',
  'asX', 'asY', 'asZ', 'adc_mv', 'gpio_m', 'gpio_n', 'battery_pct',
];

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------
function finite(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function formatNumber(value, digits = 2) {
  const number = finite(value);
  if (number === null) return '—';
  return number.toFixed(digits);
}

function formatCount(value) {
  const number = finite(value);
  if (number === null) return '—';
  try {
    return new Intl.NumberFormat(currentLanguageLabel(), { maximumFractionDigits: 0 }).format(number);
  } catch {
    return String(Math.round(number));
  }
}

function formatTime(seconds) {
  const total = Math.max(0, finite(seconds) || 0);
  const minutes = Math.floor(total / 60);
  const remainder = total - minutes * 60;
  return `T+${String(minutes).padStart(2, '0')}:${remainder.toFixed(1).padStart(4, '0')}`;
}

function tr(key, fallbackKey) {
  const value = t(key);
  if (value !== key) return value;
  return fallbackKey ? t(fallbackKey) : value;
}

function setText(idOrElement, text) {
  const element = typeof idOrElement === 'string' ? els[idOrElement] : idOrElement;
  if (!element) return;
  const next = text === null || text === undefined ? '—' : String(text);
  if (element.textContent !== next) element.textContent = next;
}

function setHidden(idOrElement, hidden) {
  const element = typeof idOrElement === 'string' ? els[idOrElement] : idOrElement;
  if (!element) return;
  element.hidden = Boolean(hidden);
}

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* localStorage can be unavailable in private/file contexts */
  }
}

function loadSphereBackground() {
  const value = readStorage('trajviz.rpmBg');
  return value === 'transparent' ? 'transparent' : 'white';
}

function loadRadius() {
  const value = finite(readStorage(RADIUS_KEY));
  if (value === null || value < 0 || value > 10) return DEFAULT_RADIUS;
  return value;
}

function loadSavedLanguage() {
  return readStorage(LANGUAGE_KEY) === 'zh' ? 'zh' : 'en';
}

function shortSessionLabel(label) {
  const text = String(label || '—');
  const parts = text.split('/');
  return parts[parts.length - 1] || text;
}

function selectedSessionEntry() {
  if (!state.sessions.length) return null;
  const id = state.selectedSessionId || state.defaultSessionId;
  return state.sessions.find((session) => session.id === id) || state.sessions[0];
}

function hideToast() {
  if (!els.toast) return;
  els.toast.classList.remove('is-visible');
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
    state.toastTimer = null;
  }
}

function showToast(message, isError = false) {
  if (!els.toast) return;
  hideToast();
  els.toast.textContent = message;
  els.toast.classList.toggle('is-error', Boolean(isError));
  els.toast.classList.add('is-visible');
  state.toastTimer = window.setTimeout(() => {
    els.toast.classList.remove('is-visible');
    state.toastTimer = null;
  }, 3800);
}

function setConnection(kind, label) {
  if (!els['conn-pill']) return;
  els['conn-pill'].classList.remove('is-idle', 'is-scan', 'is-live', 'is-replay', 'is-demo', 'is-warn', 'is-error', 'is-done');
  els['conn-pill'].classList.add(`is-${kind || 'idle'}`);
  setText('conn-label', label);
}

function downloadFile(filename, mimeType, content) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function timestampForFilename(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

// ---------------------------------------------------------------------------
// Risk model.  The same thresholds drive live badges and the report table so
// a "good" live window and a "good" report row mean the same thing.
// ---------------------------------------------------------------------------
function centrifugalAcceleration(gyroP95Dps, radiusM) {
  const gyro = finite(gyroP95Dps);
  const radius = finite(radiusM);
  if (gyro === null || radius === null) return null;
  const omega = gyro * Math.PI / 180;
  return omega * omega * radius;
}

function residualRisk(value) {
  const number = finite(value);
  if (number === null) return null;
  if (number <= 0.05) return { key: 'risk.residual.excellent', css: 'good' };
  if (number <= 0.2) return { key: 'risk.residual.good', css: 'good' };
  if (number <= 1.0) return { key: 'risk.residual.elevated', css: 'warn' };
  return { key: 'risk.residual.high', css: 'bad' };
}

function coverageRisk(value) {
  const number = finite(value);
  if (number === null) return null;
  if (number >= 80) return { key: 'risk.coverage.high', css: 'good' };
  if (number >= 50) return { key: 'risk.coverage.medium', css: 'warn' };
  return { key: 'risk.coverage.low', css: 'bad' };
}

function centrifugalRisk(value) {
  const number = finite(value);
  if (number === null) return null;
  if (number <= 0.05) return { key: 'risk.centrifugal.low', css: 'good' };
  if (number <= 0.2) return { key: 'risk.centrifugal.caution', css: 'warn' };
  return { key: 'risk.centrifugal.high', css: 'bad' };
}

function regimeRisk(regime) {
  const key = regime && ['idle', 'single_axis', 'dual_axis', 'three_axis'].includes(regime) ? regime : 'idle';
  return { key: `regime.${key}`, css: 'neutral' };
}

function setRiskBadge(id, text, css = 'neutral') {
  const element = els[id];
  if (!element) return;
  element.textContent = text;
  element.className = `risk-badge ${css}`;
}

// ---------------------------------------------------------------------------
// Language / static UI
// ---------------------------------------------------------------------------
function updateLanguageButtons() {
  if (!els['lang-en'] || !els['lang-zh']) return;
  els['lang-en'].classList.toggle('is-active', state.language === 'en');
  els['lang-zh'].classList.toggle('is-active', state.language === 'zh');
  els['lang-en'].setAttribute('aria-pressed', String(state.language === 'en'));
  els['lang-zh'].setAttribute('aria-pressed', String(state.language === 'zh'));
}

function initializeLanguage() {
  const language = loadSavedLanguage();
  setLanguage(language);
  state.language = language;
  document.documentElement.lang = currentLanguageLabel();
  document.title = t('app.title');
  applyStaticTranslations(document);
  updateLanguageButtons();
}

function changeLanguage(language) {
  const next = language === 'zh' ? 'zh' : 'en';
  if (next === state.language) return;
  setLanguage(next);
  state.language = next;
  writeStorage(LANGUAGE_KEY, next);
  writeStorage('rpm-lab-lang', next);
  writeStorage('rpm-gravity-lab.locale', next);
  document.documentElement.lang = currentLanguageLabel();
  document.title = t('app.title');
  applyStaticTranslations(document);
  updateLanguageButtons();
  hideToast();
  if (els['drop-flash']) els['drop-flash'].classList.remove('is-visible');
  refreshDynamicUi();
}

function refreshDynamicUi() {
  renderSourceCards(state.lastState);
  renderPipelineMetrics(state.lastState);
  populateSessionSelect();
  updateRangeCard();
  renderRangeMetrics();
  updateEmptyState();
  if (chart) chart.draw();
  if (smgChart) smgChart.draw();
  if (state.reportOpen) renderReport();
}

// ---------------------------------------------------------------------------
// Frame ingestion / animation
// ---------------------------------------------------------------------------
function enqueueFrames(frames) {
  if (!Array.isArray(frames) || !frames.length) return;
  let batch = frames;
  let incomingEpoch = null;
  for (let i = batch.length - 1; i >= 0; i -= 1) {
    const candidate = batch[i]?.session_id;
    if (candidate !== undefined && candidate !== null) {
      incomingEpoch = String(candidate);
      break;
    }
  }
  const activeEpoch = state.queuedEpoch || (state.frameEpoch !== null ? String(state.frameEpoch) : null);
  if (incomingEpoch && activeEpoch && incomingEpoch !== activeEpoch) {
    let start = batch.length;
    while (start > 0 && String(batch[start - 1]?.session_id) === incomingEpoch) start -= 1;
    batch = batch.slice(start);
    state.queue = [];
    state.queuedEpoch = incomingEpoch;
  } else if (incomingEpoch && !activeEpoch) {
    state.queuedEpoch = incomingEpoch;
  }
  if (state.queue.length + batch.length > MAX_PENDING_FRAMES) {
    const drop = Math.max(1, Math.ceil((state.queue.length + batch.length) / 2));
    state.queue.splice(0, drop);
    state.clientDropped += drop;
  }
  for (const frame of batch) state.queue.push(frame);
}

function processQueuedFrames() {
  if (!state.queue.length) return;
  const batch = state.queue;
  state.queue = [];
  for (const frame of batch) applyFrame(frame);
  if (!state.queue.length) state.queuedEpoch = state.frameEpoch !== null ? String(state.frameEpoch) : null;
}

function applyFrame(frame) {
  if (!frame) return;
  const incomingEpoch = frame.session_id !== undefined && frame.session_id !== null ? String(frame.session_id) : null;
  if (incomingEpoch) {
    if (state.frameEpoch !== null && incomingEpoch !== String(state.frameEpoch)) {
      resetVisualData({ refreshEmpty: false });
      state.frameEpoch = incomingEpoch;
    } else if (state.frameEpoch === null) {
      state.frameEpoch = incomingEpoch;
    }
  }
  state.latestFrame = frame;
  if (chart) chart.push(frame);
  accumulateSmg(frame);
  recordFrame(frame);
  if (scene && scene.ready) scene.updateFrame(frame);
  state.hasFrames = true;
  if (els['empty-state']) els['empty-state'].hidden = true;
  setText('time-readout', formatTime(frame.t_rel));
  setText('sp-trel', formatNumber(frame.t_rel, 2));
  if (frame.raw && frame.raw.dev_ms !== undefined && frame.raw.dev_ms !== '') setText('sp-devs', formatNumber(frame.raw.dev_ms, 0));
  if (frame.drop) showDropFlash(frame);
}

function showDropFlash(frame) {
  if (!els['drop-flash']) return;
  const missing = Number(frame.gap_missing) || 0;
  const dev = finite(frame.dev_delta_ms);
  els['drop-flash'].textContent = dev === null
    ? t('drop.flashNoDev', { missing })
    : t('drop.flash', { dev: formatNumber(dev, 0), missing });
  els['drop-flash'].classList.add('is-visible');
  if (state.dropTimer) clearTimeout(state.dropTimer);
  state.dropTimer = window.setTimeout(() => {
    els['drop-flash'].classList.remove('is-visible');
    state.dropTimer = null;
  }, 1500);
}

function animate(now) {
  window.requestAnimationFrame(animate);
  if (now - state.lastDraw < DRAW_INTERVAL_MS - 0.5) return;
  state.lastDraw = now;
  processQueuedFrames();
  if (scene && scene.ready) {
    scene.flush();
    scene.render();
    updatePointsReadout();
    countFps();
  }
}

function countFps() {
  state.fpsFrames += 1;
  const now = performance.now();
  const elapsed = now - state.fpsStart;
  if (elapsed >= 750) {
    const fps = (state.fpsFrames * 1000) / elapsed;
    setText('fps-readout', fps.toFixed(fps >= 10 ? 0 : 1));
    state.fpsFrames = 0;
    state.fpsStart = now;
  }
}

function updatePointsReadout() {
  if (!scene || !scene.ready) return;
  const counts = scene.getCounts();
  const value = state.engine === 'rpm' ? counts.rpmSegments : counts.spatialSegments;
  setText('points-readout', formatCount(value));
}


// ---------------------------------------------------------------------------
// Cumulative taSMG, CSV recording and import
// ---------------------------------------------------------------------------
function applySphereBackground() {
  const panel = document.querySelector('.viewport-panel');
  if (panel) panel.dataset.rpmBg = state.sphereBackground;
  for (const button of document.querySelectorAll('[data-rpm-bg]')) {
    const active = button.dataset.rpmBg === state.sphereBackground;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function applyRpmDisplay() {
  const vectorOptions = document.getElementById('rpm-vector-options');
  if (vectorOptions) vectorOptions.hidden = state.rpmSphereFill !== 'transparent';
  for (const button of document.querySelectorAll('[data-rpm-fill]')) {
    const active = button.dataset.rpmFill === state.rpmSphereFill;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  for (const button of document.querySelectorAll('[data-rpm-grid]')) {
    const active = (button.dataset.rpmGrid === 'show') === state.rpmReferenceGrid;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  for (const input of document.querySelectorAll('[data-rpm-layer]')) {
    input.checked = input.dataset.rpmLayer === 'gvt' ? state.rpmShowGvt : state.rpmShowHeatmap;
  }
  for (const input of document.querySelectorAll('[data-rpm-vector]')) {
    input.checked = input.dataset.rpmVector === 'current'
      ? state.rpmShowCurrentVector
      : state.rpmShowCumulativeVector;
  }
  const legendSet = (id, visible) => {
    const node = document.getElementById(id);
    if (node) node.hidden = !visible;
  };
  legendSet('legend-rpm-gvt', state.rpmShowGvt);
  legendSet('legend-rpm-heat', state.rpmShowHeatmap);
  legendSet('legend-rpm-ring', state.inspection.mode !== '3d');
  const vectorsVisible = state.rpmSphereFill === 'transparent';
  legendSet('legend-rpm-current', vectorsVisible && state.rpmShowCurrentVector);
  legendSet('legend-rpm-cumulative', vectorsVisible && state.rpmShowCumulativeVector);
  if (scene && scene.ready) {
    scene.setRpmDisplay({
      sphereFill: state.rpmSphereFill,
      referenceGrid: state.rpmReferenceGrid,
      showGvt: state.rpmShowGvt,
      showHeatmap: state.rpmShowHeatmap,
      showCurrent: state.rpmShowCurrentVector,
      showCumulative: state.rpmShowCumulativeVector,
      imageBackground: state.sphereBackground,
    });
  }
}

function setSphereBackground(mode) {
  state.sphereBackground = mode === 'transparent' ? 'transparent' : 'white';
  writeStorage('trajviz.rpmBg', state.sphereBackground);
  applySphereBackground();
  applyRpmDisplay();
}

function resetCumulativeSmg() {
  state.smg = { sum: [0, 0, 0], count: 0, log: state.smg?.log || false };
  if (smgChart) smgChart.clear();
  setText('smg-current', '—');
  setText('smg-current-g', '—');
  updateSmgButtons();
}

function updateSmgButtons() {
  for (const button of document.querySelectorAll('[data-smg-scale]')) {
    const active = button.dataset.smgScale === (state.smg?.log ? 'log' : 'linear');
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function setSmgScale(log) {
  state.smg.log = Boolean(log);
  if (smgChart) smgChart.setLog(state.smg.log);
  updateSmgButtons();
}

function accumulateSmg(frame) {
  let a = Array.isArray(frame.body_A) ? frame.body_A : null;
  if (!a && frame.raw) a = [finite(frame.raw.AX), finite(frame.raw.AY), finite(frame.raw.AZ)];
  if (!Array.isArray(a) || a.length < 3) return;
  const values = a.map(finite);
  if (values.some((value) => value === null)) return;
  state.smg.sum[0] += values[0];
  state.smg.sum[1] += values[1];
  state.smg.sum[2] += values[2];
  state.smg.count += 1;
  const magnitude = Math.hypot(
    state.smg.sum[0] / state.smg.count,
    state.smg.sum[1] / state.smg.count,
    state.smg.sum[2] / state.smg.count,
  );
  const time = finite(frame.t_rel);
  if (time !== null && smgChart) smgChart.push(time, magnitude);
  setText('smg-current', `${formatNumber(magnitude, 4)} m/s²`);
  setText('smg-current-g', `${formatNumber(magnitude / GRAVITY, 5)} g`);
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function frameToCanonical(frame) {
  const raw = frame.raw || {};
  const pick = (...keys) => {
    for (const key of keys) {
      if (raw[key] !== undefined && raw[key] !== null && raw[key] !== '') return raw[key];
    }
    return undefined;
  };
  const a = Array.isArray(frame.body_A) ? frame.body_A : [];
  const gyro = Array.isArray(frame.body_gyro) ? frame.body_gyro : [];
  const q = Array.isArray(frame.q) ? frame.q : [];
  return {
    frame_idx: pick('frame_idx', 'packet_index') ?? frame.seq,
    host_iso: pick('host_iso', 'host_utc') ?? new Date().toISOString(),
    t_mono_s: pick('t_mono_s', 'sensor_elapsed_s') ?? frame.t,
    dev_ms: pick('dev_ms', 'sensor_ms') ?? '',
    ctl_hex: pick('ctl_hex') ?? (raw.decode_status === 'ok' ? '0x0fff' : (a.length ? '0x0fff' : '')),
    pkt_len: pick('pkt_len', 'byte_count') ?? '',
    tail_len: pick('tail_len') ?? '',
    aX: pick('aX', 'aX_m_s2') ?? '',
    aY: pick('aY', 'aY_m_s2') ?? '',
    aZ: pick('aZ', 'aZ_m_s2') ?? '',
    AX: pick('AX', 'AX_m_s2') ?? a[0] ?? '',
    AY: pick('AY', 'AY_m_s2') ?? a[1] ?? '',
    AZ: pick('AZ', 'AZ_m_s2') ?? a[2] ?? '',
    gX: pick('gX') ?? gyro[0] ?? '',
    gY: pick('gY') ?? gyro[1] ?? '',
    gZ: pick('gZ') ?? gyro[2] ?? '',
    mX: pick('mX') ?? '', mY: pick('mY') ?? '', mZ: pick('mZ') ?? '',
    temp_c: pick('temp_c') ?? '',
    pressure: pick('pressure') ?? '',
    height: pick('height') ?? '',
    q_w: pick('q_w') ?? q[0] ?? '',
    q_x: pick('q_x') ?? q[1] ?? '',
    q_y: pick('q_y') ?? q[2] ?? '',
    q_z: pick('q_z') ?? q[3] ?? '',
    angleX: pick('angleX') ?? '', angleY: pick('angleY') ?? '', angleZ: pick('angleZ') ?? '',
    offsetX: pick('offsetX') ?? '', offsetY: pick('offsetY') ?? '', offsetZ: pick('offsetZ') ?? '',
    steps: pick('steps') ?? '',
    walking: pick('walking') ?? '', running: pick('running') ?? '', biking: pick('biking') ?? '', driving: pick('driving') ?? '',
    asX: pick('asX') ?? '', asY: pick('asY') ?? '', asZ: pick('asZ') ?? '',
    adc_mv: pick('adc_mv') ?? '', gpio_m: pick('gpio_m') ?? '', gpio_n: pick('gpio_n') ?? '',
    battery_pct: pick('battery_pct') ?? '',
  };
}

function updateRecordUi() {
  const rec = state.recorder;
  if (els['record-start']) els['record-start'].disabled = Boolean(rec);
  if (els['record-stop']) els['record-stop'].disabled = !rec;
  const status = els['record-status'];
  if (status) {
    status.textContent = rec
      ? t('record.recording', { name: rec.name, count: formatCount(rec.count) })
      : t('record.idle');
  }
}

function flushRecorder() {
  const rec = state.recorder;
  if (!rec || rec.fallback) return;
  rec.chain = rec.chain
    .then(async () => {
      while (rec.pending.length) {
        const chunk = `${rec.pending.join('\n')}\n`;
        rec.pending = [];
        await rec.writable.write(chunk);
      }
    })
    .catch((error) => {
      console.error('CSV recording write failed', error);
      rec.error = error;
    });
}

function recordFrame(frame) {
  const rec = state.recorder;
  if (!rec) return;
  const row = frameToCanonical(frame);
  const line = CSV_FIELDS.map((field) => csvCell(row[field])).join(',');
  rec.count += 1;
  rec.pending.push(line);
  if (!rec.fallback && rec.pending.length >= 200) flushRecorder();
  if (rec.count % 25 === 0) updateRecordUi();
}

async function startRecording() {
  if (state.recorder) return;
  const suggestedName = `rpm-${timestampForFilename()}.csv`;
  if (!window.showSaveFilePicker) {
    state.recorder = { fallback: true, name: suggestedName, pending: [], count: 0, chain: Promise.resolve() };
    updateRecordUi();
    showToast(t('toast.recordingStarted'));
    return;
  }
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName,
      types: [{ description: 'CSV recording', accept: { 'text/csv': ['.csv'] } }],
    });
    const writable = await handle.createWritable();
    await writable.write(`${CSV_FIELDS.join(',')}\n`);
    state.recorder = {
      fallback: false,
      handle,
      writable,
      name: handle.name || suggestedName,
      pending: [],
      count: 0,
      chain: Promise.resolve(),
      started: Date.now(),
    };
    updateRecordUi();
    showToast(t('toast.recordingStarted'));
  } catch (error) {
    if (error && error.name !== 'AbortError') {
      console.error('CSV recording failed to start', error);
      showToast(t('toast.recordingStartFailed'), true);
    }
    updateRecordUi();
  }
}

async function stopRecording() {
  const rec = state.recorder;
  if (!rec) return;
  try {
    if (rec.fallback) {
      downloadFile(rec.name, 'text/csv', `${CSV_FIELDS.join(',')}\n${rec.pending.join('\n')}\n`);
    } else {
      flushRecorder();
      await rec.chain;
      if (rec.error) throw rec.error;
      await rec.writable.close();
      showToast(t('toast.recordingSaved'));
    }
  } catch (error) {
    console.error('CSV recording failed to finish', error);
    showToast(t('toast.recordingFailed'), true);
  }
  state.recorder = null;
  updateRecordUi();
}

function importProgress(visible, text = '', fraction = null) {
  const wrap = els['import-progress'];
  if (!wrap) return;
  wrap.hidden = !visible;
  if (!visible) return;
  const track = wrap.querySelector('.lab-progress-track');
  const fill = els['import-progress-fill'];
  const label = els['import-progress-text'];
  if (label) label.textContent = text;
  if (track) track.classList.toggle('indeterminate', fraction === null || fraction === undefined);
  if (fill) fill.style.width = fraction === null || fraction === undefined ? '' : `${Math.max(0, Math.min(1, fraction)) * 100}%`;
}

function uploadImportCsv(file) {
  return new Promise((resolve, reject) => {
    const query = new URLSearchParams({ filename: file.name });
    const request = new XMLHttpRequest();
    request.open('POST', `/api/import?${query}`);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const percent = Math.round((event.loaded / event.total) * 100);
      importProgress(true, `${t('import.uploading')} · ${percent}%`, event.loaded / event.total);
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

async function handleImport(file) {
  if (!file) return;
  if (state.backendAvailable === false) {
    showToast(t('toast.importBackendRequired'), true);
    return;
  }
  const button = els['import-button'];
  if (button) button.classList.add('is-busy');
  importProgress(true, `${t('import.uploading')} · 0%`, 0);
  try {
    const payload = await uploadImportCsv(file);
    importProgress(true, t('import.indexing'), null);
    window.location.href = `../figures/?session=${encodeURIComponent(payload.session_id)}&auto=1`;
  } catch (error) {
    console.error('CSV import failed', error);
    importProgress(false);
    showToast(t('toast.importFailed'), true);
    if (button) button.classList.remove('is-busy');
  }
}

function resetVisualData({ refreshEmpty = true } = {}) {
  state.queue = [];
  state.queuedEpoch = null;
  state.frameEpoch = null;
  state.hasFrames = false;
  state.replayDone = false;
  state.latestFrame = null;
  state.lastState = null;
  state.pipeline = null;
  state.lastRaw = null;
  if (chart) chart.clear();
  resetCumulativeSmg();
  if (scene && scene.ready) scene.clearSession();
  if (state.dropTimer) {
    clearTimeout(state.dropTimer);
    state.dropTimer = null;
  }
  if (els['drop-flash']) els['drop-flash'].classList.remove('is-visible');
  renderPipelineMetrics(null);
  setText('points-readout', '0');
  if (refreshEmpty) updateEmptyState();
}

// ---------------------------------------------------------------------------
// Network: sessions + streams
// ---------------------------------------------------------------------------
function closeStream() {
  stopDemo();
  if (state.eventSource) {
    try {
      state.eventSource.close();
    } catch {
      /* already closed */
    }
    state.eventSource = null;
  }
}

function updateSourceButtons() {
  if (!els['mode-live'] || !els['mode-replay']) return;
  els['mode-live'].classList.toggle('is-active', state.sourceMode === 'live');
  els['mode-replay'].classList.toggle('is-active', state.sourceMode === 'replay');
  els['mode-demo']?.classList.toggle('is-active', state.sourceMode === 'demo');
  els['mode-live'].setAttribute('aria-selected', String(state.sourceMode === 'live'));
  els['mode-replay'].setAttribute('aria-selected', String(state.sourceMode === 'replay'));
  els['mode-demo']?.setAttribute('aria-selected', String(state.sourceMode === 'demo'));
}

function updateEngineButtons() {
  if (!els['engine-spatial'] || !els['engine-rpm']) return;
  els['engine-spatial'].classList.toggle('is-active', state.engine === 'spatial');
  els['engine-rpm'].classList.toggle('is-active', state.engine === 'rpm');
  els['engine-spatial'].setAttribute('aria-selected', String(state.engine === 'spatial'));
  els['engine-rpm'].setAttribute('aria-selected', String(state.engine === 'rpm'));
  if (els.app) els.app.dataset.engine = state.engine;
}

function applySourceChrome() {
  updateSourceButtons();
  if (els['source-badge']) {
    els['source-badge'].dataset.source = state.sourceMode || 'live';
    els['source-badge'].textContent = state.sourceMode === 'replay'
      ? t('source.replay')
      : state.sourceMode === 'demo' ? t('source.demo') : t('source.live');
  }
  if (state.sourceMode) {
    setHidden('live-card', state.sourceMode !== 'live');
    setHidden('replay-card', state.sourceMode !== 'replay');
  }
  applyEngineSourceVisibility();
  updateRangeCard();
}

function applyEngineSourceVisibility() {
  // Engine-specific cards/legends are controlled by CSS [data-engine].  The
  // source cards are controlled here so the top bar and sidebar agree.
  if (state.sourceMode) {
    setHidden('live-card', state.sourceMode !== 'live');
    setHidden('replay-card', state.sourceMode !== 'replay');
  }
}

async function ensureSessions(force = false) {
  if (state.sessionsLoaded && !force) return;
  if (state.sessionsPromise && !force) return state.sessionsPromise;
  let request;
  const promise = (request = fetch('/api/sessions', { cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((payload) => {
      state.sessions = Array.isArray(payload.sessions) ? payload.sessions : [];
      state.defaultSessionId = payload.default_id || state.sessions[0]?.id || null;
      if (!state.selectedSessionId || !state.sessions.some((session) => session.id === state.selectedSessionId)) {
        state.selectedSessionId = state.defaultSessionId;
      }
      state.sessionsLoaded = true;
      state.sessionsError = null;
      populateSessionSelect();
      renderSourceCards(state.lastState);
      updateEmptyState();
      if (state.pendingAutoFallback) maybeAutoFallback();
    })
    .catch((error) => {
      state.sessions = [];
      state.defaultSessionId = null;
      state.selectedSessionId = null;
      state.sessionsLoaded = false;
      state.sessionsError = error?.message || String(error);
      populateSessionSelect();
      renderSourceCards(state.lastState);
      updateEmptyState();
      showToast(t('toast.sessionsLoadFailed'), true);
    })
    .finally(() => {
      if (state.sessionsPromise === request) state.sessionsPromise = null;
    }));
  // The assignment must happen before the async callbacks can settle.
  state.sessionsPromise = promise;
  return promise;
}

function populateSessionSelect() {
  const select = els['replay-session'];
  if (!select) return;
  select.innerHTML = '';
  if (!state.sessions.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = state.sessionsError
      ? t('empty.sessionsError.title')
      : state.sessionsLoaded
        ? t('empty.replay.noSessions.title')
        : t('status.replay.starting');
    select.appendChild(option);
    select.disabled = true;
  } else {
    select.disabled = false;
    for (const session of state.sessions) {
      const option = document.createElement('option');
      option.value = session.id;
      const parts = [shortSessionLabel(session.label)];
      if (finite(session.rate_hz) !== null) parts.push(`${formatNumber(session.rate_hz, 0)} Hz`);
      if (finite(session.duration_s) !== null) parts.push(`${formatNumber(session.duration_s, 1)} s`);
      option.textContent = parts.join(' · ');
      option.title = session.label || session.id;
      select.appendChild(option);
    }
    const wanted = selectedSessionEntry();
    select.value = wanted?.id || '';
  }
  if (els['replay-start']) els['replay-start'].disabled = !state.sessions.length;
  updateRangeCard();
}

function switchSource(mode, { initial = false, auto = false } = {}) {
  if ((mode === 'live' || mode === 'replay') && state.backendAvailable === false) {
    showToast(t(mode === 'live' ? 'toast.liveHardware' : 'toast.backendRequired'), true);
    return Promise.resolve();
  }
  const seq = ++state.sourceSwitchSeq;
  state.allowAutoFallback = Boolean(initial && mode === 'live');
  state.pendingAutoFallback = false;
  return (async () => {
    if (mode === 'replay') await ensureSessions();
    if (seq !== state.sourceSwitchSeq) return;
    closeStream();
    state.sourceMode = mode;
    state.replaySeeking = false;
    state.replaySeekTarget = 0;
    updateSourceButtons();
    if (mode === 'demo') connectDemo();
    else if (mode === 'live') connectLive();
    else connectReplay();
  })();
}

async function probeBackend() {
  try {
    const response = await fetch('/api/health', { cache: 'no-store' });
    if (!response.ok) return false;
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return false;
    const payload = await response.json();
    return Boolean(payload?.ok);
  } catch {
    return false;
  }
}

function stopDemo() {
  if (state.demoTimer) {
    window.clearInterval(state.demoTimer);
    state.demoTimer = null;
  }
}

function demoTick() {
  const demo = state.demoData;
  if (!demo || state.sourceMode !== 'demo') return;
  const duration = finite(demo.duration) ?? finite(demo.session?.duration_s) ?? 0;
  if (duration <= 0) return;
  let elapsed = (performance.now() - state.demoStart) / 1000;
  if (elapsed >= duration) {
    state.demoStart = performance.now();
    state.demoFrameIndex = 0;
    state.demoStateIndex = 0;
    resetVisualData({ refreshEmpty: false });
    state.replayInfo = demo.session || null;
    state.sourceCode = 'playing';
    elapsed = 0;
  }
  const frameBatch = [];
  while (state.demoFrameIndex < demo.frames.length && (demo.frames[state.demoFrameIndex].t_rel ?? 0) <= elapsed) {
    frameBatch.push(demo.frames[state.demoFrameIndex]);
    state.demoFrameIndex += 1;
  }
  if (frameBatch.length) enqueueFrames(frameBatch);
  let statePayload = null;
  while (state.demoStateIndex < demo.states.length && (demo.states[state.demoStateIndex].t_rel ?? 0) <= elapsed) {
    statePayload = demo.states[state.demoStateIndex];
    state.demoStateIndex += 1;
  }
  if (statePayload) applyState(statePayload);
}

function connectDemo() {
  closeStream();
  const demo = window.RPM_DEMO;
  if (!demo || !Array.isArray(demo.frames) || !Array.isArray(demo.states)) {
    state.sourceMode = 'demo';
    state.sourceCode = 'error';
    renderSourceCards(null);
    updateEmptyState();
    showToast(t('toast.demoUnavailable'), true);
    return;
  }
  state.sourceMode = 'demo';
  state.sourceCode = 'playing';
  state.demoData = demo;
  state.replayInfo = demo.session || null;
  state.replaySeekOffset = 0;
  state.replayRel = 0;
  state.replayDragging = false;
  state.replayDone = false;
  state.clientDropped = 0;
  state.demoFrameIndex = 0;
  state.demoStateIndex = 0;
  resetVisualData({ refreshEmpty: false });
  applySourceChrome();
  renderSourceCards(null);
  updateEmptyState();
  state.demoStart = performance.now();
  state.demoTimer = window.setInterval(demoTick, 25);
}

function connectLive() {
  closeStream();
  state.sourceMode = 'live';
  state.sourceCode = 'connecting';
  state.replayInfo = null;
  state.clientDropped = 0;
  resetVisualData({ refreshEmpty: false });
  applySourceChrome();
  renderSourceCards(null);
  updateEmptyState();

  const es = new EventSource('/api/live/stream');
  state.eventSource = es;

  es.addEventListener('hello', (event) => {
    if (state.eventSource !== es) return;
    try {
      const payload = JSON.parse(event.data);
      updateFlowChip(payload);
    } catch {
      /* heartbeat / malformed hello does not break the stream */
    }
  });
  es.addEventListener('state', (event) => {
    if (state.eventSource !== es) return;
    try {
      applyState(JSON.parse(event.data));
    } catch (error) {
      console.error('Malformed live state', error);
    }
  });
  es.addEventListener('frames', (event) => {
    if (state.eventSource !== es) return;
    try {
      const payload = JSON.parse(event.data);
      enqueueFrames(payload.frames);
    } catch (error) {
      console.error('Malformed live frame batch', error);
    }
  });
  es.onerror = () => {
    if (state.eventSource !== es) return;
    state.sourceCode = 'reconnecting';
    renderSourceCards(null);
    updateEmptyState();
  };
}

function connectReplay({ preserve = false } = {}) {
  closeStream();
  state.sourceMode = 'replay';
  state.sourceCode = preserve ? 'seeking' : 'starting';
  state.replayDone = false;
  state.replayHelloSeen = preserve ? state.replayHelloSeen : false;
  state.replaySeeking = preserve;
  state.replayInfo = preserve ? state.replayInfo : null;
  state.replayDragging = false;
  state.clientDropped = 0;
  if (!preserve) resetVisualData({ refreshEmpty: false });
  applySourceChrome();
  const entry = selectedSessionEntry();
  if (!entry) {
    state.sourceCode = state.sessionsError ? 'error' : state.sessionsLoaded ? 'empty' : 'starting';
    renderSourceCards(null);
    updateEmptyState();
    return;
  }
  state.selectedSessionId = entry.id;
  state.replayInfo = entry;
  if (els['replay-session']) els['replay-session'].value = entry.id;
  renderSourceCards(null);
  updateEmptyState();

  const params = new URLSearchParams({
    session: entry.id,
    speed: String(state.speed),
  });
  if (state.replaySeekOffset > 0) params.set('start_s', String(state.replaySeekOffset));
  const es = new EventSource(`/api/replay/stream?${params.toString()}`);
  state.eventSource = es;

  es.addEventListener('hello', (event) => {
    if (state.eventSource !== es) return;
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }
    if (state.replayHelloSeen && !state.replaySeeking) {
      resetVisualData({ refreshEmpty: false });
      state.replayDone = false;
      state.sourceCode = 'starting';
    }
    state.replayHelloSeen = true;
    if (payload.session) {
      state.replayInfo = payload.session;
      state.selectedSessionId = payload.session.id || state.selectedSessionId;
    }
    updateFlowChip(payload);
    renderSourceCards(null);
    updateEmptyState();
  });
  es.addEventListener('state', (event) => {
    if (state.eventSource !== es) return;
    try {
      applyState(JSON.parse(event.data));
    } catch (error) {
      console.error('Malformed replay state', error);
    }
  });
  es.addEventListener('frames', (event) => {
    if (state.eventSource !== es) return;
    try {
      const payload = JSON.parse(event.data);
      if (state.replaySeeking) {
        resetVisualData({ refreshEmpty: false });
        state.replaySeeking = false;
        state.replaySeekTarget = 0;
        state.sourceCode = 'playing';
        state.replayDone = false;
        renderSourceCards(null);
      }
      enqueueFrames(payload.frames);
    } catch (error) {
      console.error('Malformed replay frame batch', error);
    }
  });
  es.addEventListener('done', (event) => {
    if (state.eventSource !== es) return;
    let payload = {};
    try {
      payload = JSON.parse(event.data);
    } catch {
      /* default to completed */
    }
    state.replayDone = true;
    state.replaySeeking = false;
    state.replaySeekTarget = 0;
    state.sourceCode = payload.status_code || 'ended';
    closeStream();
    renderSourceCards(state.lastState);
    updateEmptyState();
    showToast(state.sourceCode === 'error' ? t('toast.replayFailed') : t('toast.replayDone'), state.sourceCode === 'error');
  });
  es.onerror = () => {
    if (state.eventSource !== es || state.replayDone) return;
    state.replaySeeking = false;
    state.replaySeekTarget = 0;
    state.sourceCode = 'error';
    renderSourceCards(null);
    updateEmptyState();
  };
}

function updateFlowChip(payload) {
  if (!els['flow-chip']) return;
  const hz = finite(payload?.sse_hz) || 30;
  els['flow-chip'].textContent = `SSE ${formatNumber(hz, 0)} Hz → rAF ≤ 60`;
}

function maybeAutoFallback() {
  if (!state.allowAutoFallback || state.sourceMode !== 'live') return;
  if (!['disabled', 'unavailable'].includes(state.sourceCode)) return;
  if (!state.sessionsLoaded) {
    state.pendingAutoFallback = true;
    return;
  }
  if (!state.sessions.length) return;
  state.allowAutoFallback = false;
  state.pendingAutoFallback = false;
  showToast(t('toast.liveFallback'));
  switchSource('replay', { auto: true });
}

function applyState(data) {
  if (!data || data.source !== state.sourceMode) return;
  if (state.replaySeeking && data.source === 'replay') return;
  state.lastState = data;
  state.sourceCode = data.status_code || state.sourceCode;
  state.pipeline = data.pipeline || null;
  state.lastRaw = data.pipeline?.last_raw || null;
  if (data.source === 'replay' && data.replay?.session) {
    state.replayInfo = data.replay.session;
    if (data.session_id) state.selectedSessionId = data.session_id;
  }
  renderSourceCards(data);
  renderPipelineMetrics(data);
  if (scene && scene.ready) {
    scene.setRpmHeatmap(data.pipeline?.rpm?.heatmap);
    scene.setRpmResidual(data.pipeline?.rpm?.window);
  }
  updateEmptyState();
  maybeAutoFallback();
}

// ---------------------------------------------------------------------------
// Reading the pipeline snapshot / raw record
// ---------------------------------------------------------------------------
function rawVector(raw, keys) {
  if (!raw) return [null, null, null];
  return keys.map((key) => finite(raw[key]));
}

function rawNorm(raw, keys) {
  const vector = rawVector(raw, keys);
  if (vector.some((value) => value === null)) return null;
  return Math.hypot(...vector);
}

function renderPipelineMetrics(data) {
  const pipeline = data?.pipeline || null;
  const quality = pipeline?.quality || null;
  const raw = pipeline?.last_raw || null;
  const rpm = pipeline?.rpm || null;
  const instant = rpm?.instant || null;
  const q = pipeline?.q || [1, 0, 0, 0];

  // Spatial raw/derived card.
  const [ax, ay, az] = rawVector(raw, ['AX', 'AY', 'AZ']);
  const [gx, gy, gz] = rawVector(raw, ['gX', 'gY', 'gZ']);
  setText('sp-ax', formatNumber(ax, 2));
  setText('sp-ay', formatNumber(ay, 2));
  setText('sp-az', formatNumber(az, 2));
  setText('sp-gx', formatNumber(gx, 1));
  setText('sp-gy', formatNumber(gy, 1));
  setText('sp-gz', formatNumber(gz, 1));
  const absA = finite(instant?.abs_A) ?? rawNorm(raw, ['AX', 'AY', 'AZ']);
  const absG = finite(instant?.abs_gyro) ?? rawNorm(raw, ['gX', 'gY', 'gZ']);
  setText('sp-abs-a', formatNumber(absA, 2));
  setText('sp-abs-g', formatNumber(absG, 1));
  setText('sp-p95-a', formatNumber(rpm?.window?.abs_A_p95, 2));
  setText('sp-p95-g', formatNumber(rpm?.window?.gyro_p95_dps, 1));
  setText('sp-rate', formatNumber(pipeline?.rate_actual_hz, 1));
  setText('sp-rate-exp', formatNumber(pipeline?.rate_expected_hz, 0));
  setText('sp-gaps', formatCount(quality?.gap_events));
  setText('sp-devs', formatNumber(raw?.dev_ms, 0));
  setText('rate-readout', formatNumber(pipeline?.rate_actual_hz, 1));

  const zuptActive = Boolean(pipeline?.zupt_active);
  if (els['sp-zupt']) {
    els['sp-zupt'].textContent = t(zuptActive ? 'zupt.active' : 'zupt.idle');
    els['sp-zupt'].className = `mini-badge${zuptActive ? ' is-active' : ''}`;
  }

  // Quaternion / spatial pose card.
  setText('qnorm-badge', `‖q‖ ${formatNumber(pipeline?.q_norm, 4)}`);
  setText('q-w', formatNumber(q[0], 4));
  setText('q-x', formatNumber(q[1], 4));
  setText('q-y', formatNumber(q[2], 4));
  setText('q-z', formatNumber(q[3], 4));
  const position = Array.isArray(pipeline?.position) ? pipeline.position : [null, null, null];
  setText('pos-x', formatNumber(position[0], 3));
  setText('pos-y', formatNumber(position[1], 3));
  setText('pos-z', formatNumber(position[2], 3));
  setText('speed-readout', formatNumber(pipeline?.speed_mps, 2));
  setText('path-readout', formatNumber(pipeline?.path_length_m, 2));
  setText('disp-readout', formatNumber(pipeline?.displacement_m, 2));

  // RPM card.
  setText('rpm-q-w', formatNumber(q[0], 4));
  setText('rpm-q-x', formatNumber(q[1], 4));
  setText('rpm-q-y', formatNumber(q[2], 4));
  setText('rpm-q-z', formatNumber(q[3], 4));
  setText('rpm-window-badge', t('rpm.engine.windowBadge', { seconds: formatNumber(rpm?.window_s_target ?? 10, 0) }));

  const windowMetrics = rpm?.window || null;
  const sessionMetrics = rpm?.session || null;
  const windowSamples = Number(windowMetrics?.samples || 0);
  const hasWindow = Boolean(pipeline) && windowSamples > 0;
  setText('rpm-residual', formatNumber(windowMetrics?.residual_g_norm, 3));
  setText('rpm-residual-pct', formatNumber(finite(windowMetrics?.residual_g_ratio) === null ? null : windowMetrics.residual_g_ratio * 100, 1));
  setText('rpm-instant-a', formatNumber(instant?.abs_A, 2));
  setText('rpm-cov-window', formatNumber(windowMetrics?.coverage_pct, 1));
  setText('rpm-cov-session', formatNumber(sessionMetrics?.coverage_pct, 1));
  setText('rpm-session-residual', formatNumber(sessionMetrics?.residual_g_norm, 3));
  setText('rpm-window-duration', formatNumber(windowMetrics?.window_s, 2));
  setText('rpm-window-samples', formatCount(windowMetrics?.samples));
  setText('rpm-gyro-current', formatNumber(instant?.abs_gyro, 1));
  setText('rpm-gyro-mean', formatNumber(windowMetrics?.gyro_mean_dps, 1));
  setText('rpm-gyro-p95', formatNumber(windowMetrics?.gyro_p95_dps, 1));
  setText('rpm-gyro-max', formatNumber(windowMetrics?.gyro_max_dps, 1));
  const centrifugalP95 = centrifugalAcceleration(windowMetrics?.gyro_p95_dps, state.radius);
  const centrifugalCurrent = centrifugalAcceleration(instant?.abs_gyro, state.radius);
  setText('rpm-centrifugal', formatNumber(centrifugalP95, 3));
  setText('rpm-ac-current', formatNumber(centrifugalCurrent, 3));
  renderRpmBadges(windowMetrics, hasWindow, centrifugalP95);

  // Diagnostics / quality.
  setText('diag-valid', formatCount(quality?.valid_frames));
  setText('diag-invalid', formatCount(quality?.invalid_frames));
  setText('diag-gaps', formatCount(quality?.gap_events));
  setText('diag-missing', formatCount(quality?.missing_packets));
  setText('diag-qreject', formatCount(quality?.quat_rejected));
  setText('diag-reconnects', data?.source === 'live' ? formatCount(data?.ble?.reconnects) : '0');
  const serverDropped = finite(data?.stream?.queue_dropped) ?? finite(data?.replay?.queue_dropped) ?? 0;
  setText('diag-queuedrop', formatCount(serverDropped + state.clientDropped));
  setText('diag-devreset', formatCount(quality?.dev_resets));
  setText('diag-rate-actual', formatNumber(pipeline?.rate_actual_hz, 1));
  setText('diag-rate-expected', formatNumber(pipeline?.rate_expected_hz, 0));
  setText('diag-battery', pipeline?.battery_pct === null || pipeline?.battery_pct === undefined ? '—' : `${formatNumber(pipeline.battery_pct, 0)}%`);
  setText('diag-temp', pipeline?.temp_c === null || pipeline?.temp_c === undefined ? '—' : `${formatNumber(pipeline.temp_c, 1)} °C`);
  updateQuality(quality, pipeline);

  // Time and raw record.
  setText('time-readout', formatTime(pipeline?.last_t_rel));
  setText('sp-trel', formatNumber(pipeline?.last_t_rel, 2));
  renderRawChannels(raw);
}

function renderRpmBadges(windowMetrics, hasWindow, centrifugalP95) {
  if (!hasWindow) {
    setRiskBadge('rpm-regime-badge', '—', 'neutral');
    setRiskBadge('rpm-residual-badge', '—', 'neutral');
    setRiskBadge('rpm-coverage-badge', '—', 'neutral');
    setRiskBadge('rpm-centrifugal-badge', '—', 'neutral');
    return;
  }
  const regime = regimeRisk(windowMetrics?.regime);
  setRiskBadge(
    'rpm-regime-badge',
    t('badge.regime', { value: t(regime.key) }),
    regime.css,
  );
  const residual = residualRisk(windowMetrics?.residual_g_norm);
  setRiskBadge(
    'rpm-residual-badge',
    residual ? t('badge.residual', { value: t(residual.key) }) : '—',
    residual?.css || 'neutral',
  );
  const coverage = coverageRisk(windowMetrics?.coverage_pct);
  setRiskBadge(
    'rpm-coverage-badge',
    coverage ? t('badge.coverage', { value: t(coverage.key) }) : '—',
    coverage?.css || 'neutral',
  );
  const centrifugal = centrifugalRisk(centrifugalP95);
  setRiskBadge(
    'rpm-centrifugal-badge',
    centrifugal ? t('badge.centrifugal', { value: t(centrifugal.key) }) : '—',
    centrifugal?.css || 'neutral',
  );
}

function updateQuality(quality, pipeline) {
  const hasAny = quality && (Number(quality.valid_frames || 0) > 0 || Number(quality.invalid_frames || 0) > 0);
  if (!quality || !hasAny) {
    setText('quality-badge', t('quality.waiting'));
    if (els['quality-badge']) els['quality-badge'].className = 'mini-badge';
    setText('quality-note', t('quality.note'));
    return;
  }
  const issues = [];
  const add = (count, key) => {
    const number = Number(count || 0);
    if (number > 0) issues.push(t(key, { n: number }));
  };
  add(quality.invalid_frames, 'quality.issue.invalid');
  add(quality.gap_events, 'quality.issue.gaps');
  add(quality.missing_packets, 'quality.issue.missing');
  add(quality.quat_rejected, 'quality.issue.quat');
  add(quality.length_anomalies, 'quality.issue.length');
  if (issues.length) {
    setText('quality-badge', t('quality.issues'));
    if (els['quality-badge']) {
      els['quality-badge'].className = `mini-badge ${Number(quality.valid_frames || 0) > 0 ? 'is-warn' : 'is-danger'}`;
    }
    setText('quality-note', t('quality.note.issues', { issues: issues.join(' · ') }));
  } else {
    setText('quality-badge', t('quality.ok'));
    if (els['quality-badge']) els['quality-badge'].className = 'mini-badge is-active';
    setText('quality-note', t('quality.note'));
  }
}

function renderSourceCards(data) {
  if (!state.sourceMode) return;
  applySourceChrome();

  const liveCode = state.sourceMode === 'live' ? (state.sourceCode || 'idle') : (data?.ble?.status || state.sourceCode || 'idle');
  const liveKind = LIVE_STATUS_KIND[liveCode] || 'idle';
  const liveLabel = tr(`status.live.${liveCode}`, 'status.live.idle');
  const liveText = tr(`live.text.${liveCode}`, 'live.defaultText');
  setText('live-state-chip', liveLabel);
  setText('live-state-text', liveText);
  setText('live-reconnects', formatCount(data?.ble?.reconnects));
  setText('live-scans', formatCount(data?.ble?.scan_attempts));
  const liveError = data?.ble?.last_error;
  const showLiveError = Boolean(liveError) && !['busy', 'disabled'].includes(liveCode);
  if (els['live-error']) {
    els['live-error'].textContent = showLiveError ? t('live.errorPrefix', { error: liveError }) : '';
    els['live-error'].hidden = !showLiveError;
  }

  const seekingReplay = state.sourceMode === 'replay' && state.replaySeeking;
  const replayCode = seekingReplay
    ? 'seeking'
    : state.sourceMode === 'replay' ? (state.sourceCode || 'starting') : (data?.status_code || 'starting');
  const replayKind = REPLAY_STATUS_KIND[replayCode] || 'replay';
  const replayLabel = tr(`status.replay.${replayCode}`, 'status.replay.starting');
  setText('replay-state-chip', replayLabel);
  const replay = data?.replay || null;
  const duration = finite(replay?.session?.duration_s) ?? finite(state.replayInfo?.duration_s) ?? 0;
  const fallbackRel = state.sourceMode === 'replay' ? (finite(state.replaySeekOffset) ?? 0) : 0;
  const seekTarget = seekingReplay ? (finite(state.replaySeekTarget) ?? fallbackRel) : null;
  const lastRel = seekTarget ?? finite(data?.pipeline?.last_t_rel) ?? fallbackRel;
  state.replayRel = lastRel;
  const displayRel = state.replayDragging ? state.replayDragValue : lastRel;
  if (state.sourceMode === 'replay' && replayCode === 'starting' && !state.replayDragging) {
    setText('replay-progress-text', t('replay.progress.waiting'));
  } else {
    setText('replay-progress-text', `${formatNumber(displayRel, 1)} / ${formatNumber(duration, 1)} s`);
  }
  const progress = state.replayDragging
    ? (duration > 0 ? clamp(displayRel / duration, 0, 1) : 0)
    : seekTarget !== null
      ? (duration > 0 ? clamp(seekTarget / duration, 0, 1) : 0)
      : (finite(replay?.progress) ?? (duration > 0 ? clamp(lastRel / duration, 0, 1) : 0));
  if (els['replay-progress-fill']) els['replay-progress-fill'].style.width = `${clamp(progress, 0, 1) * 100}%`;
  if (els['replay-seek']) {
    els['replay-seek'].max = String(Math.max(0, duration));
    els['replay-seek'].disabled = state.sourceMode !== 'replay' || duration <= 0;
    if (!state.replayDragging) {
      els['replay-seek'].value = String(Math.max(0, Math.min(duration, displayRel)));
    }
  }
  const compressed = Number(replay?.compressed_gaps || 0);
  setText('replay-compressed', compressed > 0 ? t('replay.compressed', { n: compressed }) : t('replay.compressedNone'));

  if (state.sourceMode === 'live') {
    setText('source-name', data?.ble?.device_name || 'im600-V3.13');
    setConnection(liveKind, liveLabel);
  } else if (state.sourceMode === 'demo') {
    setText('source-name', state.demoData?.session?.label || t('source.demo'));
    setConnection('demo', t('source.demo'));
  } else {
    const entry = replay?.session || state.replayInfo || selectedSessionEntry();
    setText('source-name', entry?.label || '—');
    if (replayCode === 'empty') setConnection('idle', replayLabel);
    else setConnection(replayKind, replayLabel);
  }
  if (els['source-badge']) {
    els['source-badge'].dataset.source = state.sourceMode;
    els['source-badge'].textContent = state.sourceMode === 'replay'
      ? t('source.replay')
      : state.sourceMode === 'demo' ? t('source.demo') : t('source.live');
  }
  applyEngineSourceVisibility();
}

// ---------------------------------------------------------------------------
// Raw channels / empty state
// ---------------------------------------------------------------------------
function rawDisplayValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return String(value);
    if (Number.isInteger(value)) return String(value);
    if (Math.abs(value) >= 1e6 || (value !== 0 && Math.abs(value) < 1e-4)) return value.toExponential(3);
    return String(Number(value.toFixed(6)));
  }
  return String(value);
}

function renderRawChannels(raw) {
  const entries = raw && typeof raw === 'object' ? Object.entries(raw) : [];
  setText('raw-count', t('raw.fields', { n: entries.length }));
  const details = els['raw-details'];
  const grid = els['raw-grid'];
  if (!details || !grid) return;
  if (!details.open) return;
  const scrollTop = grid.scrollTop;
  grid.innerHTML = '';
  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'raw-empty';
    empty.textContent = t('raw.empty');
    grid.appendChild(empty);
    return;
  }
  for (const [key, value] of entries) {
    const row = document.createElement('div');
    row.className = 'raw-entry';
    const label = document.createElement('span');
    label.textContent = key;
    const valueElement = document.createElement('b');
    valueElement.textContent = rawDisplayValue(value);
    valueElement.title = key;
    row.append(label, valueElement);
    grid.appendChild(row);
  }
  grid.scrollTop = scrollTop;
}

function updateEmptyState() {
  if (!els['empty-state']) return;
  if (state.sceneFailed) {
    els['empty-state'].hidden = false;
    setText('empty-kicker', '');
    setText('empty-title', t('empty.webgl.title'));
    setText('empty-detail', t('empty.webgl.detail'));
    setText('empty-foot', '');
    setHidden('empty-fallback', true);
    setHidden('empty-retry', true);
    return;
  }
  if (state.hasFrames) {
    els['empty-state'].hidden = true;
    return;
  }
  els['empty-state'].hidden = false;
  const mode = state.sourceMode || 'live';
  const code = state.sourceCode || (mode === 'live' ? 'connecting' : 'starting');
  const hasSessions = state.sessions.length > 0;
  let kicker;
  let title;
  let detail;
  let foot;
  let fallbackVisible = false;
  let retryLabel;
  if (mode === 'demo') {
    setText('empty-kicker', t('empty.kicker.demo'));
    setText('empty-title', t('demo.loading.title'));
    setText('empty-detail', t('demo.loading.detail'));
    setText('empty-foot', t('demo.loading.foot'));
    setHidden('empty-fallback', true);
    setHidden('empty-retry', true);
    return;
  }
  if (mode === 'live') {
    kicker = t('empty.kicker.live');
    title = tr(`empty.live.title.${code}`, 'empty.live.title.idle');
    detail = tr(`live.text.${code}`, 'live.defaultText');
    if (code === 'error' && state.lastState?.ble?.last_error) {
      detail = `${detail} ${t('live.errorPrefix', { error: state.lastState.ble.last_error })}`;
    }
    foot = t('empty.foot.live');
    fallbackVisible = hasSessions;
    retryLabel = t('empty.retryLive');
  } else {
    kicker = t('empty.kicker.replay');
    foot = t('empty.foot.replay');
    retryLabel = t('empty.retryReplay');
    if (state.sessionsError) {
      title = t('empty.sessionsError.title');
      detail = t('empty.sessionsError.detail');
    } else if (state.sessionsLoaded && !hasSessions) {
      title = t('empty.replay.noSessions.title');
      detail = t('empty.replay.noSessions.detail');
    } else if (!state.sessionsLoaded) {
      title = t('empty.replay.title.starting');
      detail = t('replay.text.starting');
    } else {
      title = tr(`empty.replay.title.${code}`, 'empty.replay.title.starting');
      detail = tr(`replay.text.${code}`, 'replay.text.starting');
    }
  }
  setText('empty-kicker', kicker);
  setText('empty-title', title);
  setText('empty-detail', detail);
  setText('empty-foot', foot);
  setHidden('empty-fallback', !fallbackVisible);
  setHidden('empty-retry', false);
  setText('empty-retry', retryLabel);
}

// ---------------------------------------------------------------------------
// Engine, inspection, chart windows
// ---------------------------------------------------------------------------
function setEngine(engine) {
  const next = engine === 'rpm' ? 'rpm' : 'spatial';
  if (state.engine === next) return;
  state.engine = next;
  updateEngineButtons();
  if (scene && scene.ready) scene.setEngine(next);
  updatePointsReadout();
  updateEmptyState();
}

function setInspection(mode, single = state.inspection.single, dual = state.inspection.dual) {
  state.inspection = {
    mode: mode === 'single' || mode === 'dual' ? mode : '3d',
    single: ['x', 'y', 'z'].includes(single) ? single : 'x',
    dual: ['xy', 'xz', 'yz'].includes(dual) ? dual : 'xy',
  };
  for (const button of els.inspectButtons || []) {
    button.classList.toggle('is-active', button.dataset.inspect === state.inspection.mode);
  }
  for (const button of els.axisButtons || []) {
    button.classList.toggle('is-active', button.dataset.axis === state.inspection.single);
  }
  for (const button of els.pairButtons || []) {
    button.classList.toggle('is-active', button.dataset.pair === state.inspection.dual);
  }
  if (els['single-axis-row']) els['single-axis-row'].hidden = state.inspection.mode !== 'single';
  if (els['dual-axis-row']) els['dual-axis-row'].hidden = state.inspection.mode !== 'dual';
  if (scene && scene.ready) scene.setInspection(state.inspection.mode, state.inspection.single, state.inspection.dual);
  applyRpmDisplay();
}

function setChartWindow(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) {
    if (els['chart-window-input']) els['chart-window-input'].value = String(state.chartWindow);
    return;
  }
  const next = Math.max(1, Math.min(3600, Math.round(value)));
  state.chartWindow = next;
  if (els['chart-window-input'] && document.activeElement !== els['chart-window-input']) {
    els['chart-window-input'].value = String(next);
  }
  if (chart) chart.setWindow(next);
}

function replayDuration() {
  const session = state.replayInfo || selectedSessionEntry();
  return finite(session?.duration_s) ?? 0;
}

function normalizeReplaySpeed(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return state.speed;
  return Math.round(Math.max(0.1, Math.min(100, number)) * 100) / 100;
}

function applyReplaySpeed(value) {
  const next = normalizeReplaySpeed(value);
  if (els['replay-speed-input']) els['replay-speed-input'].value = String(next);
  if (next === state.speed) return;
  state.speed = next;
  if (state.sourceMode === 'replay') {
    const target = Math.max(0, finite(state.replayRel) ?? 0);
    state.replaySeekOffset = target;
    state.replaySeekTarget = target;
    state.replaySeeking = true;
    state.replayDragging = false;
    connectReplay({ preserve: true });
  }
}

function seekReplayTo(seconds) {
  const duration = replayDuration();
  const value = Number(seconds);
  if (state.sourceMode !== 'replay' || !Number.isFinite(value) || duration <= 0) return;
  const target = Math.max(0, Math.min(duration, value));
  state.replaySeekOffset = target;
  state.replaySeekTarget = target;
  state.replaySeeking = true;
  state.replayRel = target;
  state.replayDragging = false;
  state.replayDragValue = target;
  connectReplay({ preserve: true });
}

function toggleFollow() {
  state.follow = !state.follow;
  if (els['toggle-follow']) {
    els['toggle-follow'].classList.toggle('is-active', state.follow);
    els['toggle-follow'].setAttribute('aria-pressed', String(state.follow));
  }
  if (scene && scene.ready) scene.setFollow(state.follow);
}

// ---------------------------------------------------------------------------
// Radius (lever arm) --------------------------------------------------------
// ---------------------------------------------------------------------------
function syncRadiusInputs(source) {
  const value = state.radius.toFixed(2);
  for (const input of [els['lever-arm'], els['report-radius']]) {
    if (input && input !== source) input.value = Number(state.radius) === 0 ? '0' : String(Number(value));
  }
  const reportValue = els['report-radius'];
  if (reportValue && reportValue !== source) {
    reportValue.value = Number(state.radius) === 0 ? '0' : String(Number(state.radius));
  }
}

function setRadiusFromInput(input) {
  if (!input) return;
  const value = finite(input.value);
  if (value === null || value < 0 || value > 10) return;
  state.radius = value;
  writeStorage(RADIUS_KEY, String(value));
  syncRadiusInputs(input);
  if (state.pipeline) {
    const windowMetrics = state.pipeline.rpm?.window || null;
    const hasWindow = Number(windowMetrics?.samples || 0) > 0;
    setText('rpm-centrifugal', formatNumber(centrifugalAcceleration(windowMetrics?.gyro_p95_dps, state.radius), 3));
    setText('rpm-ac-current', formatNumber(centrifugalAcceleration(state.pipeline.rpm?.instant?.abs_gyro, state.radius), 3));
    renderRpmBadges(windowMetrics, hasWindow, centrifugalAcceleration(windowMetrics?.gyro_p95_dps, state.radius));
  }
  if (state.reportOpen) renderReport();
}

function normalizeRadiusInput(input) {
  if (!input) return;
  const value = finite(input.value);
  const next = value === null ? state.radius : clamp(value, 0, 10);
  state.radius = next;
  writeStorage(RADIUS_KEY, String(next));
  for (const field of [els['lever-arm'], els['report-radius']]) {
    if (field) field.value = Number(next) === 0 ? '0' : String(Number(next.toFixed(2)));
  }
  if (state.pipeline) {
    const windowMetrics = state.pipeline.rpm?.window || null;
    const hasWindow = Number(windowMetrics?.samples || 0) > 0;
    setText('rpm-centrifugal', formatNumber(centrifugalAcceleration(windowMetrics?.gyro_p95_dps, state.radius), 3));
    setText('rpm-ac-current', formatNumber(centrifugalAcceleration(state.pipeline.rpm?.instant?.abs_gyro, state.radius), 3));
    renderRpmBadges(windowMetrics, hasWindow, centrifugalAcceleration(windowMetrics?.gyro_p95_dps, state.radius));
  }
  if (state.reportOpen) renderReport();
}

// ---------------------------------------------------------------------------
// Evaluation report
// ---------------------------------------------------------------------------
function allReportRows() {
  return [...state.reportSnapshots, ...state.reportRows];
}

function reportRowName(row) {
  if (row.scope === 'segment') {
    return t('report.name.segment', {
      session: row.session_label || row.session_id || '—',
      index: (Number(row.segment_index) || 0) + 1,
      start: formatNumber(row.start_s, 1),
      end: formatNumber(row.end_s, 1),
    });
  }
  if (row.scope === 'snapshot') {
    const sourceMode = row.source_mode || 'replay';
    const source = `${t(`source.${sourceMode}`)}${row.source_label ? ` · ${row.source_label}` : ''}`;
    return t('report.name.snapshot', { source, time: row.snapshot_time || formatTime(0) });
  }
  return row.session_label || row.session_id || '—';
}

function reportRowDisplay(row) {
  const centrifugal = centrifugalAcceleration(row.gyro_p95_dps, state.radius);
  const risk = centrifugalRisk(centrifugal);
  const scopeKey = ['run', 'segment', 'snapshot'].includes(row.scope) ? row.scope : 'run';
  const modeKey = row.mode === 'spatial' ? 'spatial' : 'rpm';
  return {
    name: reportRowName(row),
    scope: t(`report.scope.${scopeKey}`),
    mode: t(`mode.${modeKey}`),
    duration: formatNumber(row.duration_s, 1),
    rate: `${formatNumber(row.rate_expected_hz, 0)} / ${formatNumber(row.rate_actual_hz, 1)}`,
    radius: formatNumber(state.radius, 2),
    residual: formatNumber(row.residual_g_norm, 3),
    coverage: formatNumber(row.coverage_pct, 1),
    regime: t(`regime.${row.regime || 'idle'}`),
    centrifugal: formatNumber(centrifugal, 3),
    risk: risk ? t(risk.key) : '—',
    riskCss: risk?.css || 'neutral',
  };
}

function reportHeaders() {
  return [
    'report.col.name',
    'report.col.scope',
    'report.col.mode',
    'report.col.duration',
    'report.col.rate',
    'report.col.radius',
    'report.col.residual',
    'report.col.coverage',
    'report.col.regime',
    'report.col.centrifugal',
    'report.col.risk',
  ].map((key) => t(key));
}

function reportRowsForExport() {
  return allReportRows().map((row) => {
    const display = reportRowDisplay(row);
    return [
      display.name,
      display.scope,
      display.mode,
      display.duration,
      display.rate,
      display.radius,
      display.residual,
      display.coverage,
      display.regime,
      display.centrifugal,
      display.risk,
    ];
  });
}

function csvEscape(value) {
  const text = String(value ?? '');
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function markdownEscape(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function reportMetadata() {
  const now = new Date();
  return {
    title: t('report.export.title'),
    generated: now.toLocaleString(currentLanguageLabel()),
    generatedIso: now.toISOString(),
    language: getLanguage(),
    radius: state.radius,
    segment: state.reportSegment,
  };
}

function exportReport(kind) {
  const rows = reportRowsForExport();
  if (!rows.length) {
    showToast(t('toast.reportNoRows'), true);
    return;
  }
  const headers = reportHeaders();
  const metadata = reportMetadata();
  const stamp = timestampForFilename();
  if (kind === 'json') {
    const objects = rows.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index]])));
    const payload = {
      title: metadata.title,
      generated_at: metadata.generatedIso,
      generated_local: metadata.generated,
      language: metadata.language,
      lever_arm_r_m: metadata.radius,
      segment_length_s: metadata.segment,
      columns: headers,
      rows: objects,
    };
    downloadFile(`trajviz-evaluation-${stamp}.json`, 'application/json;charset=utf-8', `${JSON.stringify(payload, null, 2)}\n`);
  } else if (kind === 'csv') {
    const lines = [headers.map(csvEscape).join(',')];
    for (const row of rows) lines.push(row.map(csvEscape).join(','));
    downloadFile(`trajviz-evaluation-${stamp}.csv`, 'text/csv;charset=utf-8', `\uFEFF${lines.join('\r\n')}\r\n`);
  } else {
    const lines = [
      `# ${metadata.title}`,
      '',
      `- ${t('report.export.generated')}: ${metadata.generated}`,
      `- ${t('report.export.language')}: ${metadata.language}`,
      `- ${t('report.export.radius')}: ${formatNumber(metadata.radius, 2)}`,
      `- ${t('report.export.segment')}: ${metadata.segment}`,
      '',
      `| ${headers.map(markdownEscape).join(' | ')} |`,
      `| ${headers.map(() => '---').join(' | ')} |`,
    ];
    for (const row of rows) lines.push(`| ${row.map(markdownEscape).join(' | ')} |`);
    downloadFile(`trajviz-evaluation-${stamp}.md`, 'text/markdown;charset=utf-8', `${lines.join('\n')}\n`);
  }
  showToast(t('toast.reportExported'));
}

function renderReport() {
  if (!state.reportOpen) return;
  if (els['report-segment']) els['report-segment'].value = String(state.reportSegment);
  const rows = allReportRows();
  const sessionIds = new Set();
  for (const row of rows) {
    if (row.session_id) sessionIds.add(row.session_id);
    else if (row.row_id) sessionIds.add(row.row_id);
  }
  setText('report-summary', t('report.summary', { rows: rows.length, sources: sessionIds.size }));
  if (els['report-loading']) els['report-loading'].hidden = !state.reportLoading;
  const apiError = state.reportError
    ? t('report.error', { error: state.reportError })
    : state.reportErrors.length
      ? t('report.error', { error: `${state.reportErrors[0].session_id || 'CSV'}: ${state.reportErrors[0].error || ''}` })
      : '';
  setText('report-error', apiError);
  if (els['report-error']) els['report-error'].hidden = !apiError;

  const tbody = els['report-tbody'];
  if (!tbody) return;
  tbody.innerHTML = '';
  if (!rows.length) {
    const empty = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 11;
    cell.className = 'empty-cell';
    cell.textContent = t('report.empty');
    empty.appendChild(cell);
    tbody.appendChild(empty);
    return;
  }
  for (const row of rows) {
    const display = reportRowDisplay(row);
    const tr = document.createElement('tr');
    const cells = [];
    for (const [index, value] of [
      display.name,
      display.scope,
      display.mode,
      display.duration,
      display.rate,
      display.radius,
      display.residual,
      display.coverage,
      display.regime,
      display.centrifugal,
    ].entries()) {
      const td = document.createElement('td');
      if (index === 0) td.className = 'name-cell';
      td.textContent = value;
      tr.appendChild(td);
    }
    const riskCell = document.createElement('td');
    const riskBadge = document.createElement('span');
    riskBadge.className = `risk-badge table-risk ${display.riskCss}`;
    riskBadge.textContent = display.risk;
    riskCell.appendChild(riskBadge);
    tr.appendChild(riskCell);
    tbody.appendChild(tr);
  }
}

async function loadReport(force = false) {
  if (!force && state.reportLoadedFor === state.reportSegment && !state.reportError) {
    renderReport();
    return;
  }
  const seq = ++state.reportRequestSeq;
  state.reportLoading = true;
  state.reportError = null;
  renderReport();
  try {
    const response = await fetch(`/api/reports?segment_s=${encodeURIComponent(state.reportSegment)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (seq !== state.reportRequestSeq) return;
    state.reportRows = Array.isArray(payload.rows) ? payload.rows : [];
    state.reportErrors = Array.isArray(payload.errors) ? payload.errors : [];
    state.reportGeneratedAt = payload.generated_at || null;
    state.reportLoadedFor = state.reportSegment;
  } catch (error) {
    if (seq !== state.reportRequestSeq) return;
    state.reportError = error?.message || String(error);
    state.reportRows = [];
    showToast(t('toast.reportLoadFailed'), true);
  } finally {
    if (seq === state.reportRequestSeq) {
      state.reportLoading = false;
      renderReport();
    }
  }
}

function openReport() {
  if (!els['report-layer']) return;
  if (state.backendAvailable === false) {
    showToast(t('toast.backendRequired'), true);
    return;
  }
  state.reportOpen = true;
  els['report-layer'].hidden = false;
  document.body.classList.add('report-open');
  if (els['report-segment']) els['report-segment'].value = String(state.reportSegment);
  if (els['report-radius']) els['report-radius'].value = String(Number(state.radius.toFixed(2)));
  renderReport();
  if (els['report-close']) els['report-close'].focus();
  if (state.reportLoadedFor !== state.reportSegment || state.reportError) loadReport(false);
}

function closeReport() {
  state.reportOpen = false;
  if (els['report-layer']) els['report-layer'].hidden = true;
  document.body.classList.remove('report-open');
  if (els['report-open']) els['report-open'].focus();
}

function captureReportSnapshot() {
  const pipeline = state.pipeline;
  const rpm = pipeline?.rpm;
  const windowMetrics = rpm?.window;
  if (!pipeline || !windowMetrics || Number(windowMetrics.samples || 0) <= 0) {
    showToast(t('toast.reportNoData'), true);
    return;
  }
  const entry = state.sourceMode === 'live'
    ? { label: state.lastState?.ble?.device_name || 'im600-V3.13' }
    : (state.lastState?.replay?.session || state.replayInfo || selectedSessionEntry());
  const sourceLabel = entry?.label || '—';
  const lastRel = finite(pipeline.last_t_rel) ?? 0;
  const duration = finite(windowMetrics.window_s) ?? 10;
  state.reportSnapshotSeq += 1;
  const snapshot = {
    row_id: `snapshot|${state.reportSnapshotSeq}`,
    session_id: `snapshot-${state.reportSnapshotSeq}`,
    session_label: sourceLabel,
    scope: 'snapshot',
    segment_index: null,
    mode: state.engine,
    start_s: Math.max(0, lastRel - duration),
    end_s: lastRel,
    duration_s: duration,
    rate_expected_hz: pipeline.rate_expected_hz,
    rate_actual_hz: pipeline.rate_actual_hz,
    samples: windowMetrics.samples,
    abs_A_mean: windowMetrics.abs_A_mean,
    residual_g_norm: windowMetrics.residual_g_norm,
    residual_g_ratio: windowMetrics.residual_g_ratio,
    coverage_pct: windowMetrics.coverage_pct,
    gyro_mean_dps: windowMetrics.gyro_mean_dps,
    gyro_rms_dps: rpm.session?.gyro_rms_dps ?? null,
    gyro_p95_dps: windowMetrics.gyro_p95_dps,
    gyro_max_dps: windowMetrics.gyro_max_dps,
    regime: windowMetrics.regime,
    source_mode: state.sourceMode || 'live',
    source_label: sourceLabel,
    snapshot_time: formatTime(lastRel),
  };
  state.reportSnapshots.push(snapshot);
  renderReport();
  showToast(t('toast.reportSnapshotAdded'));
}


// ---------------------------------------------------------------------------
// Residual-gravity engine: selected time range
// ---------------------------------------------------------------------------
const RANGE_UNITS = {
  residual_g_norm: 'm/s²', residual_g_ratio: 'g/g', coverage_pct: '%', abs_A_mean: 'm/s²',
  gyro_mean_dps: '°/s', gyro_rms_dps: '°/s', gyro_p95_dps: '°/s', gyro_max_dps: '°/s',
  centrifugal_p95_mps2: 'm/s²', samples: '', duration_s: 's', rate_actual_hz: 'Hz',
  window_s: 's', abs_A_p95: 'm/s²', abs_A: 'm/s²', abs_gyro: '°/s', a_c_current_mps2: 'm/s²',
  taSMG_range_g: 'g', taSMG_cumulative_g: 'g', taSMG_range_mps2: 'm/s²', taSMG_cumulative_mps2: 'm/s²',
  lever_arm_m: 'm', start_s: 's', end_s: 's', rate_hz: 'Hz',
};

function rangeEntry() {
  return state.sourceMode === 'replay' ? selectedSessionEntry() : null;
}

function rangeJobId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `range-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function setRangeStatusKey(key, vars = {}, error = false) {
  state.rangeStatus = { key, vars, text: '', error };
  renderRangeStatus();
}

function setRangeStatusText(text, error = true) {
  state.rangeStatus = { key: '', vars: {}, text, error };
  renderRangeStatus();
}

function renderRangeStatus() {
  const node = els['range-status'];
  if (!node) return;
  const status = state.rangeStatus || {};
  node.textContent = status.key ? t(status.key, status.vars) : (status.text || '');
  node.classList.toggle('is-error', Boolean(status.error));
}

function rangeProgressText(message) {
  if (message === 'Loading selected CSV' || message === 'Reading selected CSV') return t('range.progress.loading');
  if (message === 'Computing taSMG and sensor channels') return t('range.progress.computing');
  if (message === 'done') return t('range.progress.done');
  return message || t('range.progress.working');
}

function setRangeProgress(visible, message = '', fraction = null) {
  const wrap = els['range-progress'];
  if (!wrap) return;
  wrap.hidden = !visible;
  if (!visible) return;
  const track = wrap.querySelector('.lab-progress-track');
  const fill = els['range-progress-fill'];
  const label = els['range-progress-text'];
  if (track) track.classList.toggle('indeterminate', fraction === null || fraction === undefined);
  if (fill) fill.style.width = fraction === null || fraction === undefined ? '' : `${Math.max(0, Math.min(1, fraction)) * 100}%`;
  if (label) label.textContent = message;
}

function stopRangeProgress() {
  if (state.rangePollTimer) {
    window.clearInterval(state.rangePollTimer);
    state.rangePollTimer = null;
  }
  state.rangeJobId = '';
}

function startRangeProgress(jobId) {
  stopRangeProgress();
  state.rangeJobId = jobId;
  setRangeProgress(true, t('range.progress.working'), null);
  state.rangePollTimer = window.setInterval(async () => {
    if (!state.rangeJobId) return;
    try {
      const response = await fetch(`/api/studio/progress?job_id=${encodeURIComponent(jobId)}`, { cache: 'no-store' });
      if (!response.ok) return;
      const payload = await response.json();
      if (payload?.message) {
        setRangeProgress(true, rangeProgressText(payload.message), payload.fraction);
      }
    } catch {
      /* Polling is advisory; the main request reports failure. */
    }
  }, 250);
}

function rangeAvailable() {
  return state.sourceMode === 'replay' && Boolean(rangeEntry());
}

function setRangeInputsFull() {
  const session = rangeEntry();
  const duration = finite(session?.duration_s);
  if (els['range-start']) els['range-start'].value = '0';
  if (els['range-end']) els['range-end'].value = duration !== null && duration > 0 ? String(Number(duration.toFixed(3))) : '';
}

function clearRangeResults() {
  state.rangeMetrics = null;
  const results = els['range-results'];
  if (results) {
    results.hidden = true;
    results.innerHTML = '';
  }
  if (els['range-export-csv']) els['range-export-csv'].disabled = true;
  if (els['range-export-json']) els['range-export-json'].disabled = true;
}

function updateRangeCard() {
  const card = els['rpm-range-card'];
  if (!card) return;
  const available = rangeAvailable();
  const session = rangeEntry();
  const busy = Boolean(state.rangeBusy);
  const inputs = [els['range-start'], els['range-end'], els['range-full'], els['range-last-10m'], els['range-last-10s'], els['range-analyze']];
  for (const input of inputs) {
    if (input) input.disabled = !available || busy;
  }
  if (els['range-mode-badge']) {
    els['range-mode-badge'].textContent = t(
      state.sourceMode === 'replay' ? 'source.replay' : state.sourceMode === 'demo' ? 'source.demo' : 'source.live',
    );
  }
  if (!available) {
    state.rangeSessionId = null;
    if (state.rangeMetrics || state.rangeBusy) clearRangeResults();
    if (els['range-session-note']) {
      els['range-session-note'].textContent = state.sourceMode === 'replay'
        ? t('range.noSession')
        : state.sourceMode === 'demo' ? t('range.demoNote') : t('range.liveNote');
    }
    setRangeStatusKey(
      state.sourceMode === 'replay'
        ? 'range.status.noSession'
        : state.sourceMode === 'demo' ? 'range.status.demo' : 'range.status.live',
    );
    renderRangeMetrics();
    return;
  }
  if (state.rangeSessionId !== session.id) {
    state.rangeSessionId = session.id;
    setRangeInputsFull();
    clearRangeResults();
    setRangeStatusKey('range.status.idle');
  } else if (state.rangeStatus.key === 'range.status.live' || state.rangeStatus.key === 'range.status.noSession') {
    setRangeStatusKey('range.status.idle');
  }
  if (els['range-session-note']) {
    els['range-session-note'].textContent = t('range.sessionNote', {
      session: shortSessionLabel(session.label),
      seconds: formatNumber(session.duration_s, 1),
    });
  }
  if (els['range-export-csv']) els['range-export-csv'].disabled = !state.rangeMetrics;
  if (els['range-export-json']) els['range-export-json'].disabled = !state.rangeMetrics;
  renderRangeMetrics();
  renderRangeStatus();
}

function escapeRangeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function rangeMetricValue(key, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'regime' || key === 'window.regime') return t(`regime.${String(value)}`);
  if (key === 'samples' || key === 'window.samples' || key === 'a_samples' || key === 'gyro_samples') return formatCount(Number(value));
  if (key === 'residual_g_ratio' || key === 'window.residual_g_ratio') return `${formatNumber(Number(value) * 100, 2)}`;
  if (typeof value === 'number') {
    const digits = ['coverage_pct', 'residual_g_norm', 'abs_A_mean', 'abs_A_p95', 'abs_A', 'centrifugal_p95_mps2', 'a_c_current_mps2'].includes(key) ? 3 : 2;
    return formatNumber(value, digits);
  }
  return escapeRangeHtml(value);
}

function rangeMetricTile(label, value, unit = '') {
  return `<div class="metric"><span>${escapeRangeHtml(label)}</span><strong>${escapeRangeHtml(value)}</strong>${unit ? `<small>${escapeRangeHtml(unit)}</small>` : ''}</div>`;
}

function rangeSection(title, tiles) {
  if (!tiles.length) return '';
  return `<div class="range-section"><h3>${escapeRangeHtml(title)}</h3><div class="metric-grid">${tiles.join('')}</div></div>`;
}

function renderRangeMetrics() {
  const container = els['range-results'];
  if (!container) return;
  const m = state.rangeMetrics;
  if (!m) {
    container.hidden = true;
    container.innerHTML = '';
    return;
  }
  const range = m.range || {};
  const window = m.window || {};
  const instant = m.instant || {};
  const tile = (labelKey, key, value, unit = '') => rangeMetricTile(t(labelKey), value === null || value === undefined ? '—' : rangeMetricValue(key, value), unit);
  const rangeTiles = [
    tile('rpm.engine.residual', 'residual_g_norm', range.residual_g_norm, 'm/s²'),
    tile('rpm.engine.residualPct', 'residual_g_ratio', range.residual_g_ratio, '%g'),
    tile('range.coverage', 'coverage_pct', range.coverage_pct, '%'),
    tile('range.meanAbsA', 'abs_A_mean', range.abs_A_mean, 'm/s²'),
    tile('range.gyroMean', 'gyro_mean_dps', range.gyro_mean_dps, '°/s'),
    tile('range.gyroRms', 'gyro_rms_dps', range.gyro_rms_dps, '°/s'),
    tile('range.gyroP95', 'gyro_p95_dps', range.gyro_p95_dps, '°/s'),
    tile('range.gyroMax', 'gyro_max_dps', range.gyro_max_dps, '°/s'),
    tile('rpm.engine.centrifugal', 'centrifugal_p95_mps2', range.centrifugal_p95_mps2, 'm/s²'),
    tile('range.regime', 'regime', range.regime, ''),
    tile('rpm.engine.samples', 'samples', range.samples, ''),
    tile('range.duration', 'duration_s', range.duration_s, 's'),
    tile('range.rate', 'rate_actual_hz', m.rate_actual_hz, 'Hz'),
  ];
  const windowTiles = [
    tile('rpm.engine.residual', 'residual_g_norm', window.residual_g_norm, 'm/s²'),
    tile('rpm.engine.residualPct', 'residual_g_ratio', window.residual_g_ratio, '%g'),
    tile('rpm.engine.covWindow', 'coverage_pct', window.coverage_pct, '%'),
    tile('range.gyroMean', 'gyro_mean_dps', window.gyro_mean_dps, '°/s'),
    tile('range.gyroP95', 'gyro_p95_dps', window.gyro_p95_dps, '°/s'),
    tile('range.gyroMax', 'gyro_max_dps', window.gyro_max_dps, '°/s'),
    tile('rpm.engine.centrifugal', 'centrifugal_p95_mps2', window.centrifugal_p95_mps2, 'm/s²'),
    tile('range.windowDuration', 'window_s', window.window_s, 's'),
    tile('rpm.engine.samples', 'samples', window.samples, ''),
    tile('range.meanAbsA', 'abs_A_mean', window.abs_A_mean, 'm/s²'),
  ];
  const instantTiles = [
    tile('rpm.engine.instantA', 'abs_A', instant.abs_A, 'm/s²'),
    tile('range.instantGyro', 'abs_gyro', instant.abs_gyro, '°/s'),
    tile('rpm.engine.acCurrent', 'a_c_current_mps2', instant.a_c_current_mps2, 'm/s²'),
  ];
  container.innerHTML = [
    rangeSection(t('range.section.range'), rangeTiles),
    rangeSection(t('range.section.window'), windowTiles),
    rangeSection(t('range.section.instant'), instantTiles),
  ].join('');
  container.hidden = false;
}

function rangeMetricRows(metrics) {
  const rows = [];
  const units = RANGE_UNITS;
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

function csvRangeCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function rangeCsv(metrics) {
  return [['section', 'metric', 'value', 'unit'], ...rangeMetricRows(metrics)]
    .map((row) => row.map(csvRangeCell).join(','))
    .join('\n') + '\n';
}

function rangeExportBase() {
  const session = rangeEntry();
  const label = String(shortSessionLabel(session?.label || 'session')).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 48) || 'session';
  return `rpm-range-${label}-${Number(els['range-start']?.value || 0).toFixed(1)}-${Number(els['range-end']?.value || 0).toFixed(1)}`;
}

function exportRangeCsv() {
  if (!state.rangeMetrics) return;
  downloadFile(`${rangeExportBase()}.csv`, 'text/csv;charset=utf-8', rangeCsv(state.rangeMetrics));
}

function exportRangeJson() {
  if (!state.rangeMetrics) return;
  downloadFile(`${rangeExportBase()}.json`, 'application/json;charset=utf-8', JSON.stringify(state.rangeMetrics, null, 2));
}

function invalidateRangeResults() {
  if (state.rangeBusy || !state.rangeMetrics) return;
  clearRangeResults();
  setRangeStatusKey('range.status.idle');
}

function applyRangePreset(lastSeconds = null) {
  const session = rangeEntry();
  if (!session) return;
  const duration = finite(session.duration_s);
  if (duration === null || duration <= 0) return;
  const end = duration;
  const start = lastSeconds === null ? 0 : Math.max(0, duration - lastSeconds);
  if (els['range-start']) els['range-start'].value = String(Number(start.toFixed(3)));
  if (els['range-end']) els['range-end'].value = String(Number(end.toFixed(3)));
  clearRangeResults();
  setRangeStatusKey('range.status.idle');
  runRangeAnalysis();
}

async function runRangeAnalysis() {
  if (!rangeAvailable()) {
    setRangeStatusKey(
      state.sourceMode === 'replay'
        ? 'range.status.noSession'
        : state.sourceMode === 'demo' ? 'range.status.demo' : 'range.status.live',
    );
    return;
  }
  const start = finite(els['range-start']?.value);
  const end = finite(els['range-end']?.value);
  if (start === null || start < 0 || end === null || end <= start) {
    setRangeStatusKey('range.status.invalid');
    return;
  }
  if (state.rangeBusy) return;
  const seq = ++state.rangeSeq;
  const jobId = rangeJobId();
  state.rangeBusy = true;
  clearRangeResults();
  setRangeStatusKey('range.status.analyzing');
  startRangeProgress(jobId);
  updateRangeCard();
  try {
    const response = await fetch('/api/studio/metrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: rangeEntry().id,
        start_s: start,
        end_s: end,
        cumulative_origin: 'range',
        lever_arm: state.radius,
        job_id: jobId,
      }),
    });
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try { message = (await response.json()).error || message; } catch { /* keep status */ }
      throw new Error(message);
    }
    const metrics = await response.json();
    if (seq !== state.rangeSeq) return;
    state.rangeMetrics = metrics;
    if (els['range-start'] && metrics.start_s !== undefined) els['range-start'].value = String(Number(metrics.start_s).toFixed(3)).replace(/\.?0+$/, '');
    if (els['range-end'] && metrics.end_s !== undefined) els['range-end'].value = String(Number(metrics.end_s).toFixed(3)).replace(/\.?0+$/, '');
    setRangeStatusKey('range.status.ready');
  } catch (error) {
    if (seq !== state.rangeSeq) return;
    setRangeStatusText(`${t('range.status.failed')} ${error?.message || ''}`.trim());
  } finally {
    if (seq === state.rangeSeq) {
      state.rangeBusy = false;
      stopRangeProgress();
      setRangeProgress(false);
      updateRangeCard();
    }
  }
}

function exportRpmImage() {
  if (!scene || !scene.ready || state.engine !== 'rpm') return;
  const png = scene.captureRpmPng(1800);
  const svg = scene.captureRpmSvg(1800);
  if (!png || !svg) {
    showToast(t('toast.imageExportFailed'), true);
    return;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const anchor = document.createElement('a');
  anchor.href = png;
  anchor.download = `rpm-sphere-${stamp}.png`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  downloadFile(`rpm-sphere-${stamp}.svg`, 'image/svg+xml;charset=utf-8', svg);
  showToast(t('toast.imageExported'));
}

// ---------------------------------------------------------------------------
// Event wiring
// ---------------------------------------------------------------------------
function bindEvents() {
  els['engine-spatial']?.addEventListener('click', () => setEngine('spatial'));
  els['engine-rpm']?.addEventListener('click', () => setEngine('rpm'));
  els['mode-live']?.addEventListener('click', () => switchSource('live'));
  els['mode-replay']?.addEventListener('click', () => switchSource('replay'));
  els['mode-demo']?.addEventListener('click', () => switchSource('demo'));
  els['lang-en']?.addEventListener('click', () => changeLanguage('en'));
  els['lang-zh']?.addEventListener('click', () => changeLanguage('zh'));

  els['chart-window-input']?.addEventListener('change', (event) => setChartWindow(event.target.value));
  document.querySelectorAll('[data-smg-scale]').forEach((button) => {
    button.addEventListener('click', () => setSmgScale(button.dataset.smgScale === 'log'));
  });
  for (const button of document.querySelectorAll('[data-rpm-bg]')) {
    button.addEventListener('click', () => setSphereBackground(button.dataset.rpmBg));
  }
  for (const button of document.querySelectorAll('[data-rpm-fill]')) {
    button.addEventListener('click', () => {
      state.rpmSphereFill = button.dataset.rpmFill === 'transparent' ? 'transparent' : 'white';
      applyRpmDisplay();
    });
  }
  for (const button of document.querySelectorAll('[data-rpm-grid]')) {
    button.addEventListener('click', () => {
      state.rpmReferenceGrid = button.dataset.rpmGrid === 'show';
      applyRpmDisplay();
    });
  }
  for (const input of document.querySelectorAll('[data-rpm-layer]')) {
    input.addEventListener('change', () => {
      if (input.dataset.rpmLayer === 'gvt') state.rpmShowGvt = input.checked;
      else state.rpmShowHeatmap = input.checked;
      applyRpmDisplay();
    });
  }
  for (const input of document.querySelectorAll('[data-rpm-vector]')) {
    input.addEventListener('change', () => {
      if (input.dataset.rpmVector === 'current') state.rpmShowCurrentVector = input.checked;
      else state.rpmShowCumulativeVector = input.checked;
      applyRpmDisplay();
    });
  }
  document.getElementById('rpm-export')?.addEventListener('click', exportRpmImage);
  els['record-start']?.addEventListener('click', startRecording);
  els['record-stop']?.addEventListener('click', stopRecording);
  els['import-csv']?.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    handleImport(file);
  });

  els['reset-view']?.addEventListener('click', () => {
    if (scene && scene.ready) scene.resetCamera();
  });
  els['toggle-follow']?.addEventListener('click', toggleFollow);
  els['viewport']?.addEventListener('dblclick', () => {
    if (scene && scene.ready) scene.resetCamera();
  });

  for (const button of els.inspectButtons || []) {
    button.addEventListener('click', () => setInspection(button.dataset.inspect));
  }
  for (const button of els.axisButtons || []) {
    button.addEventListener('click', () => setInspection('single', button.dataset.axis, state.inspection.dual));
  }
  for (const button of els.pairButtons || []) {
    button.addEventListener('click', () => setInspection('dual', state.inspection.single, button.dataset.pair));
  }

  for (const input of [els['lever-arm'], els['report-radius']]) {
    if (!input) continue;
    input.addEventListener('input', () => setRadiusFromInput(input));
    input.addEventListener('change', () => normalizeRadiusInput(input));
  }
  els['lever-arm']?.addEventListener('input', invalidateRangeResults);
  els['range-start']?.addEventListener('input', invalidateRangeResults);
  els['range-end']?.addEventListener('input', invalidateRangeResults);
  els['range-analyze']?.addEventListener('click', runRangeAnalysis);
  els['range-full']?.addEventListener('click', () => applyRangePreset(null));
  els['range-last-10m']?.addEventListener('click', () => applyRangePreset(600));
  els['range-last-10s']?.addEventListener('click', () => applyRangePreset(10));
  els['range-export-csv']?.addEventListener('click', exportRangeCsv);
  els['range-export-json']?.addEventListener('click', exportRangeJson);

  els['live-retry']?.addEventListener('click', () => switchSource('live'));
  els['empty-fallback']?.addEventListener('click', () => switchSource('replay'));
  els['empty-retry']?.addEventListener('click', () => {
    if (state.sourceMode === 'replay') {
      ensureSessions(true).then(() => {
        if (state.sourceMode === 'replay') connectReplay();
      });
    } else {
      switchSource('live');
    }
  });
  els['replay-start']?.addEventListener('click', () => {
    if (state.sourceMode === 'replay') {
      state.replaySeekOffset = 0;
      state.replaySeekTarget = 0;
      state.replaySeeking = false;
      state.replayRel = 0;
      state.replayDragging = false;
      connectReplay();
    }
  });
  els['replay-session']?.addEventListener('change', (event) => {
    state.selectedSessionId = event.target.value || selectedSessionEntry()?.id || null;
    state.replaySeekOffset = 0;
    state.replaySeekTarget = 0;
    state.replaySeeking = false;
    state.replayRel = 0;
    state.replayDragging = false;
    updateRangeCard();
    if (state.sourceMode === 'replay') connectReplay();
  });
  els['replay-speed-input']?.addEventListener('change', (event) => applyReplaySpeed(event.target.value));
  els['replay-speed-input']?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyReplaySpeed(event.target.value);
    }
  });
  els['replay-seek']?.addEventListener('input', (event) => {
    const value = Number(event.target.value);
    if (!Number.isFinite(value)) return;
    state.replayDragging = true;
    state.replayDragValue = value;
    renderSourceCards(state.lastState);
  });
  els['replay-seek']?.addEventListener('change', (event) => {
    state.replayDragging = false;
    seekReplayTo(Number(event.target.value));
  });

  els['raw-details']?.addEventListener('toggle', () => renderRawChannels(state.lastRaw));

  els['report-open']?.addEventListener('click', openReport);
  els['report-close']?.addEventListener('click', closeReport);
  els['report-backdrop']?.addEventListener('click', closeReport);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.reportOpen) closeReport();
  });
  els['report-refresh']?.addEventListener('click', () => loadReport(true));
  els['report-segment']?.addEventListener('change', (event) => {
    state.reportSegment = Number(event.target.value) || DEFAULT_SEGMENT_S;
    state.reportRows = [];
    state.reportErrors = [];
    state.reportError = null;
    state.reportLoadedFor = null;
    renderReport();
    if (state.reportOpen) loadReport(true);
  });
  els['report-snapshot']?.addEventListener('click', captureReportSnapshot);
  els['report-export-md']?.addEventListener('click', () => exportReport('md'));
  els['report-export-csv']?.addEventListener('click', () => exportReport('csv'));
  els['report-export-json']?.addEventListener('click', () => exportReport('json'));
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function cacheElements() {
  document.querySelectorAll('[id]').forEach((element) => {
    els[element.id] = element;
  });
  els.inspectButtons = [...document.querySelectorAll('.seg-btn[data-inspect]')];
  els.axisButtons = [...document.querySelectorAll('.axis-btn[data-axis]')];
  els.pairButtons = [...document.querySelectorAll('.axis-btn[data-pair]')];
}

function initializeChart() {
  try {
    chart = new TelemetryChart(els['telemetry-chart'], els['chart-tooltip']);
    chart.setWindow(state.chartWindow);
    smgChart = new CumulativeSmgChart(els['smg-chart'], els['smg-tooltip']);
    smgChart.setLog(Boolean(state.smg.log));
    updateSmgButtons();
    window.setInterval(() => {
      if (chart) chart.draw();
      if (smgChart) smgChart.draw();
    }, 100);
  } catch (error) {
    console.error('Chart initialization failed', error);
  }
}

function initializeScene() {
  try {
    scene = new ObservatoryScene(els.viewport);
    scene.setEngine(state.engine);
    scene.setFollow(state.follow);
    scene.setInspection(state.inspection.mode, state.inspection.single, state.inspection.dual);
    applyRpmDisplay();
  } catch (error) {
    console.error('3D scene initialization failed', error);
    state.sceneFailed = true;
    scene = null;
    updateEmptyState();
    showToast(t('toast.webglInitFailed'), true);
  }
}

async function boot() {
  cacheElements();
  initializeLanguage();
  bindEvents();
  initializeChart();
  initializeScene();
  setInspection(state.inspection.mode, state.inspection.single, state.inspection.dual);
  setChartWindow(state.chartWindow);
  updateLanguageButtons();
  updateEngineButtons();
  applySphereBackground();
  applyRpmDisplay();
  updateSmgButtons();
  updateRecordUi();
  updateSourceButtons();
  updatePointsReadout();
  if (els['lever-arm']) els['lever-arm'].value = String(Number(state.radius.toFixed(2)));
  if (els['report-radius']) els['report-radius'].value = String(Number(state.radius.toFixed(2)));
  // Always run the frame pump so the chart still works when WebGL fails.
  window.requestAnimationFrame(animate);
  const backend = await probeBackend();
  state.backendAvailable = backend;
  if (backend) {
    ensureSessions();
    await switchSource('live', { initial: true });
  } else {
    state.sessionsLoaded = true;
    state.sessions = [];
    state.sessionsError = null;
    state.defaultSessionId = null;
    state.selectedSessionId = null;
    populateSessionSelect();
    setHidden('static-demo-banner', false);
    await switchSource('demo', { initial: true });
  }
  updateEmptyState();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
