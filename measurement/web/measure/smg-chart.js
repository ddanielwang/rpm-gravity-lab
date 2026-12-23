import { t } from './i18n.js';

function finite(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function niceStep(raw) {
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const exponent = Math.floor(Math.log10(raw));
  const fraction = raw / (10 ** exponent);
  if (fraction <= 1) return 1 * (10 ** exponent);
  if (fraction <= 2) return 2 * (10 ** exponent);
  if (fraction <= 5) return 5 * (10 ** exponent);
  return 10 * (10 ** exponent);
}

function niceRange(minimum, maximum, isLog) {
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) return { min: 0, max: 1, step: 0.25 };
  if (isLog) {
    const low = Math.max(1e-12, minimum);
    const minExp = Math.floor(Math.log10(low));
    const maxExp = Math.ceil(Math.log10(Math.max(low * 1.01, maximum)));
    return { min: 10 ** minExp, max: 10 ** maxExp, minExp, maxExp };
  }
  if (minimum === maximum) {
    const pad = Math.abs(minimum) > 1e-9 ? Math.abs(minimum) * 0.1 : 1;
    minimum -= pad;
    maximum += pad;
  }
  const step = niceStep((maximum - minimum) / 4);
  return {
    min: Math.floor(minimum / step) * step,
    max: Math.ceil(maximum / step) * step,
    step: step || 1,
  };
}

export class CumulativeSmgChart {
  constructor(canvas, tooltip) {
    this.canvas = canvas;
    this.tooltip = tooltip;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.points = [];
    this.log = false;
    this.maxPoints = 20000;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.hoverIndex = null;
    this.resizeObserver = null;
    this._lastGeometry = null;
    if (this.canvas && this.ctx) {
      this.resizeObserver = new ResizeObserver(() => { this.resize(); this.draw(); });
      this.resizeObserver.observe(this.canvas.parentElement || this.canvas);
      this.canvas.addEventListener('mousemove', (event) => this.onMouseMove(event));
      this.canvas.addEventListener('mouseleave', () => this.onMouseLeave());
      this.resize();
    }
  }

  setLog(value) {
    this.log = Boolean(value);
    this.draw();
  }

  clear() {
    this.points = [];
    this.hoverIndex = null;
    if (this.tooltip) this.tooltip.hidden = true;
    this.draw();
  }

  push(t, value) {
    const time = finite(t);
    const smg = finite(value);
    if (time === null || smg === null) return;
    if (this.points.length && time + 1e-6 < this.points[this.points.length - 1].t) {
      this.clear();
    }
    const last = this.points[this.points.length - 1];
    if (!last || time - last.t >= 0.12) {
      this.points.push({ t: time, v: smg });
      if (this.points.length > this.maxPoints) {
        this.points = this.points.filter((_, index) => index % 2 === 0 || index === this.points.length - 1);
      }
    } else {
      last.v = smg;
    }
  }

  resize() {
    if (!this.canvas) return;
    const parent = this.canvas.parentElement;
    const width = Math.max(160, Math.floor(parent?.clientWidth || this.canvas.clientWidth || 320));
    const height = Math.max(150, Math.floor(parent?.clientHeight || this.canvas.clientHeight || 200));
    const dpr = window.devicePixelRatio || 1;
    if (this.width === width && this.height === height && this.dpr === dpr) return;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
  }

  onMouseMove(event) {
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const geometry = this._lastGeometry;
    if (!geometry || !this.points.length) return;
    const ratio = (x - geometry.left) / Math.max(1, geometry.right - geometry.left);
    const time = geometry.tMin + ratio * (geometry.tMax - geometry.tMin);
    let closest = 0;
    let distance = Infinity;
    for (let i = 0; i < this.points.length; i += 1) {
      const d = Math.abs(this.points[i].t - time);
      if (d < distance) { distance = d; closest = i; }
    }
    this.hoverIndex = closest;
    const point = this.points[closest];
    if (this.tooltip) {
      this.tooltip.hidden = false;
      this.tooltip.textContent = `t = ${point.t.toFixed(1)} s · taSMG = ${point.v.toFixed(4)} m/s²`;
      const left = Math.min(rect.width - 150, Math.max(10, x + 12));
      this.tooltip.style.left = `${left}px`;
      this.tooltip.style.top = `12px`;
    }
    this.draw();
  }

  onMouseLeave() {
    this.hoverIndex = null;
    if (this.tooltip) this.tooltip.hidden = true;
    this.draw();
  }

  draw() {
    if (!this.ctx || !this.canvas || !this.width) return;
    this.resize();
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const pad = { left: 62, right: 18, top: 18, bottom: 38 };
    const left = pad.left;
    const right = W - pad.right;
    const top = pad.top;
    const bottom = H - pad.bottom;
    const textColor = '#6e6e73';
    const lineColor = '#d2d2d7';
    const gridColor = '#e8e8ed';
    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
    ctx.lineWidth = 1;

    const data = this.points;
    if (!data.length) {
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.fillText(t('smg.empty'), W / 2, H / 2);
      return;
    }
    const tMin = data[0].t;
    const tMax = Math.max(data[data.length - 1].t, tMin + 0.5);
    const values = data.map((p) => (this.log ? Math.max(1e-12, p.v) : p.v));
    const range = niceRange(Math.min(...values), Math.max(...values), this.log);
    const xScale = (time) => left + ((time - tMin) / Math.max(1e-9, tMax - tMin)) * (right - left);
    const yScale = (value) => {
      if (this.log) {
        const y0 = Math.log10(range.min);
        const y1 = Math.log10(range.max);
        return bottom - ((Math.log10(Math.max(1e-12, value)) - y0) / Math.max(1e-12, y1 - y0)) * (bottom - top);
      }
      return bottom - ((value - range.min) / Math.max(1e-9, range.max - range.min)) * (bottom - top);
    };

    // Grid and y ticks.
    const yTicks = [];
    if (this.log) {
      for (let exp = range.minExp; exp <= range.maxExp; exp += 1) {
        yTicks.push(10 ** exp);
        if (exp > range.minExp) {
          yTicks.push(2 * (10 ** (exp - 1)), 5 * (10 ** (exp - 1)));
        }
      }
      yTicks.sort((a, b) => a - b);
    } else {
      const count = Math.max(2, Math.min(6, Math.round((bottom - top) / 46)));
      for (let i = 0; i <= count; i += 1) {
        yTicks.push(range.min + ((range.max - range.min) * i) / count);
      }
    }
    ctx.strokeStyle = gridColor;
    ctx.fillStyle = textColor;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const tick of yTicks) {
      const y = yScale(tick);
      if (y < top - 2 || y > bottom + 2) continue;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      let label;
      if (this.log) {
        label = tick >= 1 ? tick.toFixed(0) : tick.toExponential(0).replace('e-', 'e−');
      } else {
        label = Math.abs(tick) >= 10 ? tick.toFixed(0) : tick.toFixed(Math.abs(tick) < 0.1 ? 3 : 2);
      }
      ctx.fillText(label, left - 8, y);
    }

    // x ticks.
    const xCount = 5;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i <= xCount; i += 1) {
      const x = left + ((right - left) * i) / xCount;
      const value = tMin + ((tMax - tMin) * i) / xCount;
      ctx.strokeStyle = gridColor;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.fillStyle = textColor;
      ctx.fillText(value.toFixed(tMax - tMin >= 100 ? 0 : 1), x, bottom + 9);
    }

    // Axes.
    ctx.strokeStyle = lineColor;
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left, bottom);
    ctx.lineTo(right, bottom);
    ctx.stroke();

    // Area.
    ctx.beginPath();
    data.forEach((point, index) => {
      const x = xScale(point.t);
      const y = yScale(point.v);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.lineTo(xScale(data[data.length - 1].t), bottom);
    ctx.lineTo(xScale(data[0].t), bottom);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, 'rgba(0, 113, 227, 0.18)');
    gradient.addColorStop(1, 'rgba(0, 113, 227, 0)');
    ctx.fillStyle = gradient;
    ctx.fill();

    // Line.
    ctx.beginPath();
    data.forEach((point, index) => {
      const x = xScale(point.t);
      const y = yScale(point.v);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#0071e3';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // Current point.
    const current = data[data.length - 1];
    ctx.beginPath();
    ctx.arc(xScale(current.t), yScale(current.v), 3, 0, Math.PI * 2);
    ctx.fillStyle = '#0071e3';
    ctx.fill();

    // Hover marker.
    if (this.hoverIndex !== null && data[this.hoverIndex]) {
      const point = data[this.hoverIndex];
      const x = xScale(point.t);
      const y = yScale(point.v);
      ctx.strokeStyle = '#8e8e93';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0071e3';
      ctx.fill();
    }

    // Axis labels.
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(t('smg.axisX'), (left + right) / 2, H - 4);
    ctx.save();
    ctx.translate(15, (top + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t('smg.axisY'), 0, 0);
    ctx.restore();

    this._lastGeometry = { left, right, top, bottom, tMin, tMax };
  }
}
