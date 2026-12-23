import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import {
  idealGyroAtTime,
  idealSpecificForceAtTime,
  residualAtTime,
  type SimulationData,
} from '../physics/simulation'
import { sceneRegistry } from '../three/sceneRegistry'
import { Icon } from './Icon'

const GRAVITY = 9.80665

interface FigureLabProps {
  open: boolean
  onClose: () => void
  single: SimulationData
  dual: SimulationData
  duration: number
}

type Tab = 'smg' | 'axes' | 'gvt'
type Mode = 'single' | 'dual'

const COLORS = {
  single: '#ff9f0a',
  dual: '#30b0c7',
  ax: '#ff3b30',
  ay: '#248a3d',
  az: '#0071e3',
  gx: '#ff9500',
  gy: '#af52de',
  gz: '#5ac8fa',
  grid: '#e5e5ea',
  axis: '#d2d2d7',
  text: '#1d1d1f',
  muted: '#6e6e73',
}

function finite(value: number): number | null {
  return Number.isFinite(value) ? value : null
}

function niceStep(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 1
  const exponent = Math.floor(Math.log10(raw))
  const fraction = raw / 10 ** exponent
  if (fraction <= 1) return 10 ** exponent
  if (fraction <= 2) return 2 * 10 ** exponent
  if (fraction <= 5) return 5 * 10 ** exponent
  return 10 * 10 ** exponent
}

function niceRange(minimum: number, maximum: number, log: boolean) {
  if (log) {
    const low = Math.max(1e-12, minimum)
    const minExp = Math.floor(Math.log10(low))
    const maxExp = Math.ceil(Math.log10(Math.max(low * 1.01, maximum)))
    return { min: 10 ** minExp, max: 10 ** maxExp, minExp, maxExp, step: 1 }
  }
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) return { min: 0, max: 1, step: 0.25, minExp: 0, maxExp: 0 }
  if (minimum === maximum) {
    const pad = Math.abs(minimum) > 1e-9 ? Math.abs(minimum) * 0.1 : 1
    minimum -= pad
    maximum += pad
  }
  const step = niceStep((maximum - minimum) / 4)
  return {
    min: Math.floor(minimum / step) * step,
    max: Math.ceil(maximum / step) * step,
    step: step || 1,
    minExp: 0,
    maxExp: 0,
  }
}

function tickLabel(value: number, log: boolean): string {
  if (log) return value >= 1 ? value.toFixed(0) : value.toExponential(0).replace('e-', 'e−')
  const abs = Math.abs(value)
  if (abs >= 100) return value.toFixed(0)
  if (abs >= 1) return value.toFixed(1)
  if (abs >= 0.01) return value.toFixed(2)
  return value === 0 ? '0' : value.toExponential(1)
}

function numeric(value: string): number | null {
  if (value.trim() === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function drawPanel(
  ctx: CanvasRenderingContext2D,
  rect: { left: number; top: number; width: number; height: number },
  options: {
    title: string
    yLabel: string
    xMin: number
    xMax: number
    series: { label: string; color: string; values: (number | null)[] }[]
    yMin: number | null
    yMax: number | null
    log: boolean
    xLabels: boolean
  },
) {
  const { left, top, width, height } = rect
  const scale = width / 1120
  const values = options.series.flatMap((s) => s.values.filter((v): v is number => v !== null))
  const range = niceRange(
    options.yMin ?? Math.min(...(values.length ? values : [0])),
    options.yMax ?? Math.max(...(values.length ? values : [1])),
    options.log,
  )
  if (options.log) {
    range.min = Math.max(1e-12, range.min)
    range.max = Math.max(range.max, range.min * 10)
  }
  const inside = { left: left + 52 * scale, top: top + 35 * scale, right: left + width - 18 * scale, bottom: top + height - 34 * scale }
  const xFor = (i: number, count: number) => inside.left + (i / Math.max(1, count - 1)) * (inside.right - inside.left)
  const yFor = (value: number) => {
    if (options.log) {
      const lo = Math.log10(range.min)
      const hi = Math.log10(range.max)
      return inside.bottom - ((Math.log10(Math.max(1e-12, value)) - lo) / Math.max(1e-12, hi - lo)) * (inside.bottom - inside.top)
    }
    return inside.bottom - ((value - range.min) / Math.max(1e-12, range.max - range.min)) * (inside.bottom - inside.top)
  }
  ctx.save()
  ctx.fillStyle = COLORS.text
  ctx.textBaseline = 'middle'
  ctx.font = `600 ${12.5 * scale}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`
  ctx.textAlign = 'left'
  ctx.fillText(options.title, left, top + 16 * scale)
  ctx.font = `${10 * scale}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`
  ctx.fillStyle = COLORS.muted
  // Horizontal grid + y ticks.
  let yTicks: number[] = []
  if (options.log) {
    for (let exp = range.minExp; exp <= range.maxExp; exp += 1) {
      yTicks.push(10 ** exp)
      if (exp > range.minExp) {
        yTicks.push(2 * 10 ** (exp - 1), 5 * 10 ** (exp - 1))
      }
    }
    yTicks = [...new Set(yTicks)].sort((a, b) => a - b)
  } else {
    const count = 4
    for (let i = 0; i <= count; i += 1) yTicks.push(range.min + ((range.max - range.min) * i) / count)
  }
  ctx.lineWidth = 1
  ctx.textAlign = 'right'
  for (const tick of yTicks) {
    const y = yFor(tick)
    if (y < inside.top - 1 || y > inside.bottom + 1) continue
    ctx.strokeStyle = COLORS.grid
    ctx.beginPath()
    ctx.moveTo(inside.left, y)
    ctx.lineTo(inside.right, y)
    ctx.stroke()
    ctx.fillStyle = COLORS.muted
    ctx.fillText(tickLabel(tick, options.log), inside.left - 7 * scale, y)
  }
  // Vertical grid.
  const xCount = 5
  ctx.textAlign = 'center'
  for (let i = 0; i <= xCount; i += 1) {
    const x = inside.left + ((inside.right - inside.left) * i) / xCount
    ctx.strokeStyle = COLORS.grid
    ctx.beginPath()
    ctx.moveTo(x, inside.top)
    ctx.lineTo(x, inside.bottom)
    ctx.stroke()
    if (options.xLabels) {
      ctx.fillStyle = COLORS.muted
      const value = options.xMin + ((options.xMax - options.xMin) * i) / xCount
      ctx.fillText(value.toFixed(Math.abs(options.xMax - options.xMin) >= 100 ? 0 : 1), x, inside.bottom + 13 * scale)
    }
  }
  ctx.strokeStyle = COLORS.axis
  ctx.beginPath()
  ctx.moveTo(inside.left, inside.top)
  ctx.lineTo(inside.left, inside.bottom)
  ctx.lineTo(inside.right, inside.bottom)
  ctx.stroke()
  // Y label.
  ctx.save()
  ctx.translate(left + 13 * scale, (inside.top + inside.bottom) / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.fillStyle = COLORS.muted
  ctx.textAlign = 'center'
  ctx.font = `${10 * scale}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`
  ctx.fillText(options.yLabel, 0, 0)
  ctx.restore()
  // Series.
  for (const series of options.series) {
    ctx.strokeStyle = series.color
    ctx.lineWidth = 1.5 * scale
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    let started = false
    series.values.forEach((value, index) => {
      if (value === null) { started = false; return }
      const x = xFor(index, series.values.length)
      const y = yFor(options.log ? Math.max(1e-12, value) : value)
      if (!started) { ctx.moveTo(x, y); started = true } else ctx.lineTo(x, y)
    })
    ctx.stroke()
  }
  // Legend.
  if (options.series.length > 1) {
    ctx.font = `${9.5 * scale}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`
    ctx.textAlign = 'left'
    let cursor = inside.right
    for (const series of [...options.series].reverse()) {
      const textWidth = ctx.measureText(series.label).width
      cursor -= textWidth
      ctx.fillStyle = COLORS.muted
      ctx.fillText(series.label, cursor, top + 16 * scale)
      cursor -= 18 * scale
      ctx.strokeStyle = series.color
      ctx.lineWidth = 2 * scale
      ctx.beginPath()
      ctx.moveTo(cursor, top + 16 * scale)
      ctx.lineTo(cursor + 12 * scale, top + 16 * scale)
      ctx.stroke()
      cursor -= 12 * scale
    }
  }
  ctx.restore()
}

function drawSmgFigure(
  canvas: HTMLCanvasElement,
  single: SimulationData,
  dual: SimulationData,
  options: { start: number; end: number; log: boolean; yMin: number | null; yMax: number | null; title: string; labels: (en: string, zh: string) => string },
) {
  const width = canvas.width
  const height = canvas.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  const count = 500
  const times = Array.from({ length: count + 1 }, (_, i) => options.start + ((options.end - options.start) * i) / count)
  const singleValues = times.map((t) => residualAtTime(single, t))
  const dualValues = times.map((t) => residualAtTime(dual, t))
  const scale = width / 1200
  const titleSize = 20 * scale
  ctx.fillStyle = COLORS.text
  ctx.font = `650 ${titleSize}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(options.title || options.labels('Cumulative taSMG', '累积 taSMG'), 24 * scale, 30 * scale)
  ctx.font = `${11 * scale}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`
  ctx.fillStyle = COLORS.muted
  ctx.fillText(`${options.start.toFixed(1)}–${options.end.toFixed(1)} s`, 24 * scale, 50 * scale)
  drawPanel(ctx, { left: 24 * scale, top: 64 * scale, width: width - 48 * scale, height: height - 76 * scale }, {
    title: '',
    yLabel: 'taSMG (g)',
    xMin: options.start,
    xMax: options.end,
    series: [
      { label: 'Single', color: COLORS.single, values: singleValues },
      { label: 'Dual', color: COLORS.dual, values: dualValues },
    ],
    yMin: options.yMin,
    yMax: options.yMax,
    log: options.log,
    xLabels: true,
  })
}

function drawAxesFigure(
  canvas: HTMLCanvasElement,
  sim: SimulationData,
  mode: Mode,
  options: {
    start: number
    end: number
    accelMin: number | null
    accelMax: number | null
    gyroMin: number | null
    gyroMax: number | null
    title: string
    labels: (en: string, zh: string) => string
  },
) {
  const width = canvas.width
  const height = canvas.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  const count = 500
  const times = Array.from({ length: count + 1 }, (_, i) => options.start + ((options.end - options.start) * i) / count)
  const accel = times.map((t) => idealSpecificForceAtTime(sim, t))
  const gyro = times.map((t) => idealGyroAtTime(sim, t).map((value) => (value * 180) / Math.PI))
  const scale = width / 1200
  const titleSize = 20 * scale
  ctx.fillStyle = COLORS.text
  ctx.font = `650 ${titleSize}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(options.title || options.labels('Ideal 3-axis acceleration and angular rate', '理想三轴加速度与角速度'), 24 * scale, 30 * scale)
  ctx.font = `${11 * scale}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`
  ctx.fillStyle = COLORS.muted
  ctx.fillText(`${mode === 'single' ? options.labels('Single axis', '单轴') : options.labels('Dual axis', '双轴')} · ${options.start.toFixed(1)}–${options.end.toFixed(1)} s`, 24 * scale, 50 * scale)
  const panelTop = 66 * scale
  const panelHeight = (height - panelTop - 18 * scale) / 2
  drawPanel(ctx, { left: 24 * scale, top: panelTop, width: width - 48 * scale, height: panelHeight }, {
    title: '',
    yLabel: 'Acceleration (m/s²)',
    xMin: options.start,
    xMax: options.end,
    series: [
      { label: 'AX', color: COLORS.ax, values: accel.map((v) => v[0]) },
      { label: 'AY', color: COLORS.ay, values: accel.map((v) => v[1]) },
      { label: 'AZ', color: COLORS.az, values: accel.map((v) => v[2]) },
    ],
    yMin: options.accelMin,
    yMax: options.accelMax,
    log: false,
    xLabels: false,
  })
  drawPanel(ctx, { left: 24 * scale, top: panelTop + panelHeight, width: width - 48 * scale, height: panelHeight }, {
    title: '',
    yLabel: 'Angular rate (°/s)',
    xMin: options.start,
    xMax: options.end,
    series: [
      { label: 'gX', color: COLORS.gx, values: gyro.map((v) => v[0]) },
      { label: 'gY', color: COLORS.gy, values: gyro.map((v) => v[1]) },
      { label: 'gZ', color: COLORS.gz, values: gyro.map((v) => v[2]) },
    ],
    yMin: options.gyroMin,
    yMax: options.gyroMax,
    log: false,
    xLabels: true,
  })
}

function downloadDataUrl(dataUrl: string, filename: string) {
  const anchor = document.createElement('a')
  anchor.href = dataUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

export function FigureLab({ open, onClose, single, dual, duration }: FigureLabProps) {
  const { t, locale } = useI18n()
  const L = useCallback((en: string, zh: string) => (locale === 'zh' ? zh : en), [locale])
  const [tab, setTab] = useState<Tab>('smg')
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(duration)
  const [mode, setMode] = useState<Mode>('dual')
  const [log, setLog] = useState(false)
  const [smgMin, setSmgMin] = useState('')
  const [smgMax, setSmgMax] = useState('')
  const [accelMin, setAccelMin] = useState('')
  const [accelMax, setAccelMax] = useState('')
  const [gyroMin, setGyroMin] = useState('')
  const [gyroMax, setGyroMax] = useState('')
  const [title, setTitle] = useState('')
  const [view, setView] = useState<'oblique' | 'front' | 'side' | 'north' | 'south'>('oblique')
  const [size, setSize] = useState(2400)
  const [gvtPreview, setGvtPreview] = useState<string | null>(null)
  const [gvtError, setGvtError] = useState('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (!open) return
    setEnd((value) => Math.min(Math.max(value, 0.1), duration))
    setStart((value) => Math.min(Math.max(value, 0), duration - 0.1))
  }, [open, duration])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const safeStart = Math.max(0, Math.min(start, duration))
  const safeEnd = Math.max(safeStart + 0.1, Math.min(end, duration))

  useEffect(() => {
    if (!open || tab === 'gvt') return
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = 1200
    canvas.height = tab === 'smg' ? 600 : 760
    if (tab === 'smg') {
      drawSmgFigure(canvas, single, dual, {
        start: safeStart,
        end: safeEnd,
        log,
        yMin: numeric(smgMin),
        yMax: numeric(smgMax),
        title,
        labels: L,
      })
    } else {
      const sim = mode === 'single' ? single : dual
      drawAxesFigure(canvas, sim, mode, {
        start: safeStart,
        end: safeEnd,
        accelMin: numeric(accelMin),
        accelMax: numeric(accelMax),
        gyroMin: numeric(gyroMin),
        gyroMax: numeric(gyroMax),
        title,
        labels: L,
      })
    }
  }, [open, tab, single, dual, mode, safeStart, safeEnd, log, smgMin, smgMax, accelMin, accelMax, gyroMin, gyroMax, title, L])

  useEffect(() => {
    if (!open || tab !== 'gvt') return
    setGvtError('')
    const timer = window.setTimeout(() => {
      const scene = sceneRegistry[mode]
      if (!scene) {
        setGvtPreview(null)
        setGvtError(L('The 3D scene is not ready. Close the lab and retry.', '三维场景尚未就绪，请关闭后重试。'))
        return
      }
      scene.setView(view)
      const dataUrl = scene.capturePng(2400, safeStart, safeEnd)
      if (!dataUrl) {
        setGvtPreview(null)
        setGvtError(L('Could not render the selected range.', '无法渲染所选时间段。'))
        return
      }
      setGvtPreview(dataUrl)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [open, tab, mode, view, safeStart, safeEnd, L])

  const exportTheoryCsv = () => {
    const sim = mode === 'single' ? single : dual
    const rows = ['t_s,ideal_x_model,ideal_y_model,ideal_z_model']
    for (let i = 0; i < sim.sampleCount; i += 1) {
      const off = i * 3
      rows.push(`${(i * sim.dt).toFixed(6)},${sim.positions[off].toFixed(9)},${sim.positions[off + 1].toFixed(9)},${sim.positions[off + 2].toFixed(9)}`)
    }
    const blob = new Blob([rows.join('\n') + '\n'], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    downloadDataUrl(url, `rpm-theory-${mode}-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`)
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const exportFigure = () => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
    if (tab === 'gvt') {
      if (!gvtPreview) return
      downloadDataUrl(gvtPreview, `rpm-gvt-${mode}-${timestamp}.png`)
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = tab === 'smg' ? Math.round(size / 2) : Math.round(size * 0.6333)
    if (tab === 'smg') {
      drawSmgFigure(canvas, single, dual, {
        start: safeStart,
        end: safeEnd,
        log,
        yMin: numeric(smgMin),
        yMax: numeric(smgMax),
        title,
        labels: L,
      })
      downloadDataUrl(canvas.toDataURL('image/png'), `rpm-tasm-${timestamp}.png`)
    } else {
      drawAxesFigure(canvas, mode === 'single' ? single : dual, mode, {
        start: safeStart,
        end: safeEnd,
        accelMin: numeric(accelMin),
        accelMax: numeric(accelMax),
        gyroMin: numeric(gyroMin),
        gyroMax: numeric(gyroMax),
        title,
        labels: L,
      })
      downloadDataUrl(canvas.toDataURL('image/png'), `rpm-axes-${mode}-${timestamp}.png`)
    }
  }

  const exportGvt = () => {
    if (gvtPreview) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      downloadDataUrl(gvtPreview, `rpm-gvt-${mode}-${timestamp}.png`)
    }
  }

  const views = useMemo(
    () => [
      ['oblique', L('Oblique', '斜视')],
      ['front', L('Front', '正视')],
      ['side', L('Side', '侧视')],
      ['north', L('North +Z', '北极 +Z')],
      ['south', L('South -Z', '南极 −Z')],
    ] as [typeof view, string][],
    [L],
  )

  if (!open) return null
  return (
    <div className="figure-lab-layer" role="dialog" aria-modal="true" aria-label={L('Figure lab', '图像工作台')}>
      <div className="figure-lab-backdrop" onClick={onClose} />
      <section className="figure-lab">
        <header className="figure-lab-head">
          <div>
            <div className="eyebrow">{L('PUBLICATION PREVIEW', '发表级图像')}</div>
            <h2>{L('Figure lab', '图像工作台')}</h2>
            <p>{L('Select a time range, inspect ideal sensor channels and export high-resolution PNG figures.', '选择时间段，查看理想传感器通道，并导出高分辨率 PNG 图像。')}</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t('common.close')}>
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="figure-lab-controls">
          <label>
            <span>{L('Start (s)', '开始 (s)')}</span>
            <input type="number" min={0} max={duration} step={0.1} value={start} onChange={(event) => setStart(Number(event.target.value))} />
          </label>
          <label>
            <span>{L('End (s)', '结束 (s)')}</span>
            <input type="number" min={0} max={duration} step={0.1} value={end} onChange={(event) => setEnd(Number(event.target.value))} />
          </label>
          <label>
            <span>{L('Mode', '模式')}</span>
            <select value={mode} onChange={(event) => setMode(event.target.value as Mode)}>
              <option value="single">{L('Single axis', '单轴')}</option>
              <option value="dual">{L('Dual axis', '双轴')}</option>
            </select>
          </label>
          <label>
            <span>{L('Export width', '导出宽度')}</span>
            <select value={size} onChange={(event) => setSize(Number(event.target.value))}>
              <option value={1600}>1600 px</option>
              <option value={2400}>2400 px</option>
              <option value={3200}>3200 px</option>
            </select>
          </label>
        </div>

        <div className="figure-lab-tabs" role="tablist">
          {[
            ['smg', L('Cumulative taSMG', '累积 taSMG')],
            ['axes', L('3-axis channels', '三轴通道')],
            ['gvt', L('GVT range', 'GVT 时间段')],
          ].map(([id, label]) => (
            <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id as Tab)} role="tab" aria-selected={tab === id}>
              {label}
            </button>
          ))}
        </div>

        {tab === 'smg' ? (
          <div className="figure-lab-options">
            <label className="figure-check"><input type="checkbox" checked={log} onChange={(event) => setLog(event.target.checked)} />{L('Logarithmic', '对数')}</label>
            <label><span>{L('Y min (g)', 'Y 下限 (g)')}</span><input type="text" inputMode="decimal" value={smgMin} onChange={(event) => setSmgMin(event.target.value)} placeholder={L('auto', '自动')} /></label>
            <label><span>{L('Y max (g)', 'Y 上限 (g)')}</span><input type="text" inputMode="decimal" value={smgMax} onChange={(event) => setSmgMax(event.target.value)} placeholder={L('auto', '自动')} /></label>
          </div>
        ) : null}

        {tab === 'axes' ? (
          <div className="figure-lab-options">
            <label><span>{L('Accel Y min', '加速度下限')}</span><input type="text" inputMode="decimal" value={accelMin} onChange={(event) => setAccelMin(event.target.value)} placeholder={L('auto', '自动')} /></label>
            <label><span>{L('Accel Y max', '加速度上限')}</span><input type="text" inputMode="decimal" value={accelMax} onChange={(event) => setAccelMax(event.target.value)} placeholder={L('auto', '自动')} /></label>
            <label><span>{L('Gyro Y min', '角速度下限')}</span><input type="text" inputMode="decimal" value={gyroMin} onChange={(event) => setGyroMin(event.target.value)} placeholder={L('auto', '自动')} /></label>
            <label><span>{L('Gyro Y max', '角速度上限')}</span><input type="text" inputMode="decimal" value={gyroMax} onChange={(event) => setGyroMax(event.target.value)} placeholder={L('auto', '自动')} /></label>
          </div>
        ) : null}

        {tab === 'gvt' ? (
          <div className="figure-lab-options">
            <label>
              <span>{L('View', '视角')}</span>
              <select value={view} onChange={(event) => setView(event.target.value as typeof view)}>
                {views.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <p className="figure-lab-note">{L('GVT is rendered from the selected mode at 2400 × 2400 px. The current camera view, layers and heat context are used; the path is restricted to the chosen time range.', 'GVT 以 2400 × 2400 px 渲染所选模式；使用当前观察视角、图层与热力背景，路径限定在所选时间段。')}</p>
          </div>
        ) : null}

        <div className="figure-lab-options">
          <label className="figure-title-field">
            <span>{L('Title (optional)', '标题（可选）')}</span>
            <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={L('Automatic title', '自动标题')} />
          </label>
        </div>

        <div className="figure-lab-preview">
          {tab === 'gvt' ? (
            gvtPreview ? <img src={gvtPreview} alt={L('GVT preview', 'GVT 预览')} /> : <p className="figure-lab-empty">{gvtError || L('Rendering selected range…', '正在渲染所选时间段…')}</p>
          ) : (
            <canvas ref={canvasRef} aria-label={L('Figure preview', '图像预览')} />
          )}
        </div>

        <footer className="figure-lab-footer">
          <span>{L('PNG · white background · axis limits above are editable', 'PNG · 白底 · 上方可编辑坐标范围')}</span>
          <div className="figure-lab-footer-actions">
            <button type="button" className="figure-lab-secondary" onClick={exportTheoryCsv}>
              {L('Export theory CSV', '导出理论 CSV')}
            </button>
            <button type="button" className="figure-lab-export" onClick={tab === 'gvt' ? exportGvt : exportFigure}> 
              <Icon name="download" size={14} />
              {L('Export PNG', '导出 PNG')}
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}
