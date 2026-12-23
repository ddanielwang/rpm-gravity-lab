import { t } from './i18n.js';

const SERIES_COLORS = {
  ax: '#ff3b30',
  ay: '#34c759',
  az: '#0071e3',
  absA: '#1d1d1f',
  gyro: '#ff9500',
};

const PAD = { left: 46, right: 12, top: 8, bottom: 34, gap: 18 };

function finite(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function niceStep(raw) {
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const exponent = Math.floor(Math.log10(raw));
  const fraction = raw / (10 ** exponent);
  let nice;
  if (fraction <= 1) nice = 1;
  else if (fraction <= 2) nice = 2;
  else if (fraction <= 5) nice = 5;
  else nice = 10;
  return nice * (10 ** exponent);
}

function niceRange(minimum, maximum) {
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) return { min: 0, max: 1, step: 0.25 };
  if (minimum === maximum) {
    const pad = Math.abs(minimum) > 1e-9 ? Math.abs(minimum) * 0.1 : 1;
    minimum -= pad;
    maximum += pad;
  }
  const span = maximum - minimum;
  const step = niceStep(span / 4);
  const min = Math.floor(minimum / step) * step;
  const max = Math.ceil(maximum / step) * step;
  return { min, max, step: step || (max - min) || 1 };
}

function lowerBound(values, target) {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (values[mid] < target) low = mid + 1;
    else high = mid;
  }
  return low;
}

export class TelemetryChart {
  constructor(canvas, tooltip) {
    this.canvas = canvas;
    this.tooltip = tooltip;
    this.ctx = canvas.getContext('2d');
    this.windowSeconds = 30;
    this.maxSamples = 12000;
    this.time = [];
    this.ax = [];
    this.ay = [];
    this.az = [];
    this.absA = [];
    this.gyro = [];
    this.hoverIndex = null;
    this.hoverX = 0;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.pendingDraw = false;
    this._lastGeometry = null;

    if (this.canvas && this.ctx) {
      this.resizeObserver = new ResizeObserver(() => {
        this.resize();
        this.draw();
      });
      this.resizeObserver.observe(this.canvas.parentElement || this.canvas);
      this.canvas.addEventListener('mousemove', (event) => this.onMouseMove(event));
      this.canvas.addEventListener('mouseleave', () => this.onMouseLeave());
      this.resize();
    }
  }

  setWindow(seconds) {
    this.windowSeconds = Number(seconds) || 30;
    this.draw();
  }

  clear() {
    this.time = [];
    this.ax = [];
    this.ay = [];
    this.az = [];
    this.absA = [];
    this.gyro = [];
    this.hoverIndex = null;
    this.tooltip.hidden = true;
    this.draw();
  }

  push(frame) {
    if (!frame) return;
    const time = finite(frame.t_rel);
    if (time === null) return;
    if (this.time.length && time + 0.001 < this.time[this.time.length - 1]) this.clear();

    const raw = frame.raw || {};
    let ax = finite(raw.AX);
    let ay = finite(raw.AY);
    let az = finite(raw.AZ);
    if ((ax === null || ay === null || az === null) && Array.isArray(frame.body_A)) {
      ax = finite(frame.body_A[0]);
      ay = finite(frame.body_A[1]);
      az = finite(frame.body_A[2]);
    }
    let absA = finite(frame.abs_A);
    if (absA === null && ax !== null && ay !== null && az !== null) {
      absA = Math.hypot(ax, ay, az);
    }
    let gyro = finite(frame.gyro_norm);
    if (gyro === null && Array.isArray(frame.body_gyro)) {
      const gx = finite(frame.body_gyro[0]);
      const gy = finite(frame.body_gyro[1]);
      const gz = finite(frame.body_gyro[2]);
      if (gx !== null && gy !== null && gz !== null) gyro = Math.hypot(gx, gy, gz);
    }

    this.time.push(time);
    this.ax.push(ax);
    this.ay.push(ay);
    this.az.push(az);
    this.absA.push(absA);
    this.gyro.push(gyro);

    if (this.time.length > this.maxSamples) {
      const trim = this.time.length - this.maxSamples + 1000;
      this.time.splice(0, trim);
      this.ax.splice(0, trim);
      this.ay.splice(0, trim);
      this.az.splice(0, trim);
      this.absA.splice(0, trim);
      this.gyro.splice(0, trim);
      if (this.hoverIndex !== null) this.hoverIndex = Math.max(0, this.hoverIndex - trim);
    }
  }

  resize() {
    if (!this.canvas) return;
    const parent = this.canvas.parentElement || this.canvas;
    const rect = parent.getBoundingClientRect();
    const width = Math.max(80, Math.floor(rect.width));
    const height = Math.max(60, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
  }

  scheduleHoverDraw() {
    if (this.pendingDraw) return;
    this.pendingDraw = true;
    requestAnimationFrame(() => {
      this.pendingDraw = false;
      this.draw();
    });
  }

  onMouseMove(event) {
    if (!this.time.length) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    this.hoverX = x;
    const geometry = this.geometry();
    if (!geometry || x < PAD.left || x > geometry.width - PAD.right || y < PAD.top || y > geometry.height - PAD.bottom) {
      this.hoverIndex = null;
      this.tooltip.hidden = true;
      this.scheduleHoverDraw();
      return;
    }
    const targetTime = geometry.startTime + ((x - PAD.left) / geometry.plotWidth) * (geometry.endTime - geometry.startTime);
    let index = lowerBound(this.time, targetTime);
    if (index >= this.time.length) index = this.time.length - 1;
    if (index > 0 && Math.abs(this.time[index - 1] - targetTime) < Math.abs(this.time[index] - targetTime)) index -= 1;
    this.hoverIndex = index;
    this.updateTooltip(geometry);
    this.scheduleHoverDraw();
  }

  onMouseLeave() {
    this.hoverIndex = null;
    this.tooltip.hidden = true;
    this.scheduleHoverDraw();
  }

  geometry() {
    const width = this.width;
    const height = this.height;
    if (!width || !height || !this.time.length) return null;
    const endTime = this.time[this.time.length - 1];
    let startTime = Math.max(0, endTime - this.windowSeconds);
    if (endTime <= this.windowSeconds) startTime = 0;
    const plotWidth = width - PAD.left - PAD.right;
    const plotHeight = height - PAD.top - PAD.bottom - PAD.gap;
    if (plotWidth <= 20 || plotHeight <= 20) return null;
    const bandHeight = plotHeight / 2;
    return {
      width,
      height,
      startTime,
      endTime,
      plotWidth,
      topTop: PAD.top,
      topBottom: PAD.top + bandHeight,
      bottomTop: PAD.top + bandHeight + PAD.gap,
      bottomBottom: height - PAD.bottom,
      bandHeight,
    };
  }

  updateTooltip(geometry) {
    if (this.hoverIndex === null) {
      this.tooltip.hidden = true;
      return;
    }
    const index = this.hoverIndex;
    const tValue = this.time[index];
    const x = PAD.left + ((tValue - geometry.startTime) / (geometry.endTime - geometry.startTime || 1)) * geometry.plotWidth;
    const rows = [
      ['AX', this.ax[index], 'm/s²'],
      ['AY', this.ay[index], 'm/s²'],
      ['AZ', this.az[index], 'm/s²'],
      ['|A|', this.absA[index], 'm/s²'],
      ['|gyro|', this.gyro[index], 'deg/s'],
    ];
    const fmt = (value, digits = 2) => (value === null || value === undefined ? '—' : Number(value).toFixed(digits));
    this.tooltip.innerHTML = `
      <div class="tip-head">t = ${fmt(tValue, 2)} s</div>
      ${rows.map(([label, value, unit]) => `<div class="tip-row"><span>${label}</span><b>${fmt(value, 2)} ${unit}</b></div>`).join('')}
    `;
    this.tooltip.hidden = false;
    const tooltipWidth = this.tooltip.offsetWidth || 150;
    const left = x + 13 + tooltipWidth > this.width ? Math.max(4, x - tooltipWidth - 13) : x + 13;
    const top = Math.min(Math.max(6, this.topBandLabelY ? this.topBandLabelY : 20), this.height - 110);
    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${Math.max(6, top)}px`;
  }

  draw() {
    if (!this.ctx) return;
    this.resize();
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const width = this.width;
    const height = this.height;
    if (!this.time.length) {
      ctx.fillStyle = '#86868b';
      ctx.font = '11px "SFMono-Regular", Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t('chart.waiting'), width / 2, height / 2);
      return;
    }
    const geometry = this.geometry();
    if (!geometry) return;
    const startTime = geometry.startTime;
    const endTime = geometry.endTime;
    const firstIndex = Math.max(0, lowerBound(this.time, startTime) - 1);
    const lastIndex = Math.min(this.time.length, lowerBound(this.time, endTime) + 1);
    if (lastIndex - firstIndex < 1) return;

    const topMin = [];
    const topMax = [];
    const bottomMax = [];
    for (let i = firstIndex; i < lastIndex; i += 1) {
      for (const series of [this.ax, this.ay, this.az, this.absA]) {
        if (series[i] !== null) {
          topMin.push(series[i]);
          topMax.push(series[i]);
        }
      }
      if (this.gyro[i] !== null) bottomMax.push(this.gyro[i]);
    }
    const topRange = niceRange(
      topMin.length ? Math.min(...topMin) : 0,
      topMax.length ? Math.max(...topMax) : 1,
    );
    const bottomRange = niceRange(0, bottomMax.length ? Math.max(...bottomMax) : 10);
    if (bottomRange.min < 0) bottomRange.min = 0;

    const xForTime = (time) => PAD.left + ((time - startTime) / (endTime - startTime || 1)) * geometry.plotWidth;
    const topY = (value) => geometry.topBottom - ((value - topRange.min) / (topRange.max - topRange.min || 1)) * geometry.bandHeight;
    const bottomY = (value) => geometry.bottomBottom - ((value - bottomRange.min) / (bottomRange.max - bottomRange.min || 1)) * geometry.bandHeight;

    ctx.font = '9px "SFMono-Regular", Menlo, monospace';
    ctx.lineWidth = 1;

    // Plot backgrounds
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(PAD.left, geometry.topTop, geometry.plotWidth, geometry.bandHeight);
    ctx.fillRect(PAD.left, geometry.bottomTop, geometry.plotWidth, geometry.bandHeight);

    // Vertical time grid and ticks
    const xTicks = 6;
    for (let i = 0; i <= xTicks; i += 1) {
      const ratio = i / xTicks;
      const x = PAD.left + geometry.plotWidth * ratio;
      ctx.strokeStyle = '#e8e8ed';
      ctx.beginPath();
      ctx.moveTo(x, geometry.topTop);
      ctx.lineTo(x, geometry.bottomBottom);
      ctx.stroke();
      const timeValue = startTime + (endTime - startTime) * ratio;
      ctx.fillStyle = '#86868b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`${timeValue.toFixed(timeValue < 10 ? 1 : 0)}`, x, geometry.bottomBottom + 5);
    }
    // Top and bottom horizontal grids.
    const topTicks = Math.max(2, Math.round((topRange.max - topRange.min) / topRange.step));
    for (let i = 0; i <= topTicks; i += 1) {
      const value = topRange.min + (topRange.max - topRange.min) * (i / topTicks);
      const y = topY(value);
      ctx.strokeStyle = '#e8e8ed';
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(PAD.left + geometry.plotWidth, y);
      ctx.stroke();
      ctx.fillStyle = '#86868b';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(value.toFixed(topRange.step < 1 ? 1 : 0), PAD.left - 5, y);
    }
    const bottomTicks = Math.max(2, Math.round((bottomRange.max - bottomRange.min) / bottomRange.step));
    for (let i = 0; i <= bottomTicks; i += 1) {
      const value = bottomRange.min + (bottomRange.max - bottomRange.min) * (i / bottomTicks);
      const y = bottomY(value);
      ctx.strokeStyle = '#e8e8ed';
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(PAD.left + geometry.plotWidth, y);
      ctx.stroke();
      ctx.fillStyle = '#86868b';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(value.toFixed(bottomRange.step < 1 ? 1 : 0), PAD.left - 5, y);
    }

    // Axis/title labels
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#86868b';
    ctx.fillText(t('chart.axis.accel'), PAD.left + 6, geometry.topTop + 4);
    ctx.fillText(t('chart.axis.gyro'), PAD.left + 6, geometry.bottomTop + 4);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#86868b';
    ctx.fillText(t('chart.axis.time'), PAD.left + geometry.plotWidth / 2, geometry.height - 2);

    // Decimated plot lines
    const stride = Math.max(1, Math.ceil((lastIndex - firstIndex) / Math.max(60, geometry.plotWidth * 2)));
    const drawSeries = (series, yForValue, color, lineWidth) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let started = false;
      for (let i = firstIndex; i < lastIndex; i += stride) {
        const value = series[i];
        if (value === null) {
          started = false;
          continue;
        }
        const x = xForTime(this.time[i]);
        const y = yForValue(value);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      // Ensure the newest sample is present when the stride skips it.
      if (stride > 1 && lastIndex - 1 > firstIndex) {
        const i = lastIndex - 1;
        if (series[i] !== null) ctx.lineTo(xForTime(this.time[i]), yForValue(series[i]));
      }
      ctx.stroke();
    };
    drawSeries(this.ax, topY, SERIES_COLORS.ax, 1);
    drawSeries(this.ay, topY, SERIES_COLORS.ay, 1);
    drawSeries(this.az, topY, SERIES_COLORS.az, 1);
    drawSeries(this.absA, topY, SERIES_COLORS.absA, 1.7);
    drawSeries(this.gyro, bottomY, SERIES_COLORS.gyro, 1.4);

    // Hover crosshair and markers
    if (this.hoverIndex !== null && this.hoverIndex >= firstIndex && this.hoverIndex < lastIndex) {
      const index = this.hoverIndex;
      const x = xForTime(this.time[index]);
      ctx.strokeStyle = 'rgba(0, 113, 227, 0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, geometry.topTop);
      ctx.lineTo(x, geometry.bottomBottom);
      ctx.stroke();
      const marker = (value, yForValue, color) => {
        if (value === null) return;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, yForValue(value), 2.7, 0, Math.PI * 2);
        ctx.fill();
      };
      marker(this.ax[index], topY, SERIES_COLORS.ax);
      marker(this.ay[index], topY, SERIES_COLORS.ay);
      marker(this.az[index], topY, SERIES_COLORS.az);
      marker(this.absA[index], topY, SERIES_COLORS.absA);
      marker(this.gyro[index], bottomY, SERIES_COLORS.gyro);
    }
    this.topBandLabelY = geometry.topTop;
    if (this.hoverIndex !== null) this.updateTooltip(geometry);
  }
}
