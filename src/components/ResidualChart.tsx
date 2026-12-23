import { useId, useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { residualAtTime, type SimulationData } from '../physics/simulation'

interface ResidualChartProps {
  single: SimulationData
  dual: SimulationData
  duration: number
  currentTime: number
}

const W = 344
const H = 178
const M = { top: 12, right: 12, bottom: 28, left: 36 }
const PW = W - M.left - M.right
const PH = H - M.top - M.bottom

function samplePath(
  sim: SimulationData,
  tEnd: number,
  count: number,
  duration: number,
): string {
  const points: string[] = []
  for (let i = 0; i <= count; i += 1) {
    const t = (i / count) * tEnd
    const x = M.left + (t / Math.max(duration, 1e-9)) * PW
    const y = M.top + (1 - Math.min(1, residualAtTime(sim, t))) * PH
    points.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`)
  }
  return points.join(' ')
}


const SVG_NS = 'http://www.w3.org/2000/svg'
const EXPORT_W = 344
const EXPORT_H = 228
const EXPORT_CHART_TOP = 34

function downloadChartBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function buildChartExportSvg(
  source: SVGSVGElement,
  title: string,
  singleLabel: string,
  dualLabel: string,
  showSingle: boolean,
  showDual: boolean,
  scale: number,
): string {
  const clone = source.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', SVG_NS)
  clone.setAttribute('width', String(EXPORT_W * scale))
  clone.setAttribute('height', String(EXPORT_H * scale))
  clone.setAttribute('viewBox', `0 0 ${EXPORT_W} ${EXPORT_H}`)

  const drawing = document.createElementNS(SVG_NS, 'g')
  drawing.setAttribute('transform', `translate(0 ${EXPORT_CHART_TOP})`)
  const children = Array.from(clone.children)
  for (const child of children) {
    if (child.tagName.toLowerCase() !== 'defs') drawing.appendChild(child)
  }

  const background = document.createElementNS(SVG_NS, 'rect')
  background.setAttribute('x', '0')
  background.setAttribute('y', '0')
  background.setAttribute('width', String(EXPORT_W))
  background.setAttribute('height', String(EXPORT_H))
  background.setAttribute('fill', '#ffffff')

  const style = document.createElementNS(SVG_NS, 'style')
  style.textContent = `
    .chart-grid-line{stroke:#e7e7ec;stroke-width:1}
    .chart-axis-line{stroke:#c7c7cc;stroke-width:1}
    .chart-tick,.chart-axis-label{fill:#8e8e93;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:7.3px}
    .chart-axis-name{fill:#6e6e73;font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;font-size:7px;letter-spacing:.03em}
    .chart-guide{stroke:#e1a34a;stroke-width:1;stroke-dasharray:3 3}
    .chart-guide-label{fill:#a86f27;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:6.6px}
    .chart-line{fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
    .chart-line.full{opacity:.16;stroke-width:1.1}
    .chart-line.active{stroke-width:2}
    .chart-line.single,.chart-dot.single{stroke:#e18a00}
    .chart-line.dual,.chart-dot.dual{stroke:#008e8e}
    .chart-dot{stroke-width:1.5;fill:#fff}
    .chart-now-line{stroke:#c7c7cc;stroke-width:1;stroke-dasharray:2 3}
    .export-title{fill:#1d1d1f;font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;font-size:11px;font-weight:650}
    .export-legend{fill:#4a4a4f;font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;font-size:8px}
  `

  const titleNode = document.createElementNS(SVG_NS, 'text')
  titleNode.setAttribute('x', '12')
  titleNode.setAttribute('y', '16')
  titleNode.setAttribute('class', 'export-title')
  titleNode.textContent = title

  const legend = document.createElementNS(SVG_NS, 'g')
  let x = 12
  const addLegend = (label: string, color: string) => {
    const line = document.createElementNS(SVG_NS, 'line')
    line.setAttribute('x1', String(x))
    line.setAttribute('x2', String(x + 13))
    line.setAttribute('y1', '29')
    line.setAttribute('y2', '29')
    line.setAttribute('stroke', color)
    line.setAttribute('stroke-width', '1.7')
    line.setAttribute('stroke-linecap', 'round')
    const text = document.createElementNS(SVG_NS, 'text')
    text.setAttribute('x', String(x + 17))
    text.setAttribute('y', '32')
    text.setAttribute('class', 'export-legend')
    text.textContent = label
    legend.appendChild(line)
    legend.appendChild(text)
    x += 17 + Math.max(46, label.length * 4.6) + 14
  }
  if (showSingle) addLegend(singleLabel, '#e18a00')
  if (showDual) addLegend(dualLabel, '#008e8e')

  clone.appendChild(style)
  clone.appendChild(background)
  clone.appendChild(titleNode)
  clone.appendChild(legend)
  clone.appendChild(drawing)
  return new XMLSerializer().serializeToString(clone)
}

export function ResidualChart({
  single,
  dual,
  duration,
  currentTime,
}: ResidualChartProps) {
  const { t, num } = useI18n()
  const id = useId().replace(/:/g, '')
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [showSingle, setShowSingle] = useState(true)
  const [showDual, setShowDual] = useState(true)
  const activeCount = Math.max(8, Math.min(120, Math.round((currentTime / Math.max(duration, 1e-9)) * 120)))
  const paths = useMemo(
    () => ({
      singleFull: samplePath(single, duration, 150, duration),
      dualFull: samplePath(dual, duration, 150, duration),
      singleActive:
        currentTime > 0.01 ? samplePath(single, currentTime, activeCount, duration) : '',
      dualActive: currentTime > 0.01 ? samplePath(dual, currentTime, activeCount, duration) : '',
    }),
    [single, dual, duration, currentTime, activeCount],
  )

  const exportSvg = (scale: number) => {
    const source = svgRef.current
    if (!source) return null
    return buildChartExportSvg(
      source,
      t('analysis.chartTitle'),
      t('analysis.chartShowSingle'),
      t('analysis.chartShowDual'),
      showSingle,
      showDual,
      scale,
    )
  }

  const downloadSvg = () => {
    const xml = exportSvg(2)
    if (!xml) return
    downloadChartBlob(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }), 'residual-gravity-convergence.svg')
  }

  const downloadPng = () => {
    const xml = exportSvg(4)
    if (!xml) return
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = EXPORT_W * 4
      canvas.height = EXPORT_H * 4
      const context = canvas.getContext('2d')
      if (!context) {
        URL.revokeObjectURL(url)
        return
      }
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => {
        if (blob) downloadChartBlob(blob, 'residual-gravity-convergence.png')
        URL.revokeObjectURL(url)
      }, 'image/png')
    }
    image.onerror = () => URL.revokeObjectURL(url)
    image.src = url
  }

  const singleNow = residualAtTime(single, currentTime)
  const dualNow = residualAtTime(dual, currentTime)
  const nowX = M.left + (currentTime / Math.max(duration, 1e-9)) * PW
  const singleY = M.top + (1 - Math.min(1, singleNow)) * PH
  const dualY = M.top + (1 - Math.min(1, dualNow)) * PH
  const yTicks = [0, 0.25, 0.5, 0.75, 1]
  const guideY = M.top + (1 - 0.1) * PH

  return (
    <div className="residual-chart">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg"
        role="img"
        aria-label={t('analysis.chartTitle')}
      >
        <defs>
          <linearGradient id={`dualFill${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5dd8ca" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#5dd8ca" stopOpacity="0" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = M.top + (1 - tick) * PH
          return (
            <g key={tick}>
              <line
                x1={M.left}
                x2={W - M.right}
                y1={y}
                y2={y}
                className={tick === 0 ? 'chart-axis-line' : 'chart-grid-line'}
              />
              <text x={M.left - 7} y={y + 3} textAnchor="end" className="chart-tick">
                {tick === 0 ? '0' : num(tick, 2)}
              </text>
            </g>
          )
        })}

        <line
          x1={M.left}
          x2={W - M.right}
          y1={guideY}
          y2={guideY}
          className="chart-guide"
        />
        <text x={W - M.right} y={guideY - 4} textAnchor="end" className="chart-guide-label">
          {t('analysis.chartConverged')} · 0.1 g
        </text>

        {showDual ? <path d={paths.dualFull} className="chart-line full dual" /> : null}
        {showSingle ? <path d={paths.singleFull} className="chart-line full single" /> : null}
        {showDual ? <path d={paths.dualActive} className="chart-line active dual" /> : null}
        {showSingle ? <path d={paths.singleActive} className="chart-line active single" /> : null}

        {currentTime > 0.01 && showSingle ? (
          <circle cx={nowX} cy={singleY} r="3.3" className="chart-dot single" />
        ) : null}
        {currentTime > 0.01 && showDual ? (
          <circle cx={nowX} cy={dualY} r="3.3" className="chart-dot dual" />
        ) : null}
        {currentTime > 0.01 && (showSingle || showDual) ? (
          <line
            x1={nowX}
            x2={nowX}
            y1={M.top}
            y2={M.top + PH}
            className="chart-now-line"
          />
        ) : null}

        <text x={M.left} y={H - 13} className="chart-axis-label" textAnchor="start">
          0
        </text>
        <text x={M.left + PW / 2} y={H - 13} className="chart-axis-label" textAnchor="middle">
          {num(duration / 2, duration >= 100 ? 0 : 1)}
        </text>
        <text x={M.left + PW} y={H - 13} className="chart-axis-label" textAnchor="end">
          {num(duration, duration >= 100 ? 0 : 1)} s
        </text>
        <text x={M.left + PW / 2} y={H - 2} className="chart-axis-name" textAnchor="middle">
          {t('analysis.chartX')}
        </text>
        <text
          x={10}
          y={M.top + PH / 2}
          className="chart-axis-name"
          textAnchor="middle"
          transform={`rotate(-90 10 ${M.top + PH / 2})`}
        >
          {t('analysis.chartY')}
        </text>
      </svg>
      <div className="chart-controls">
        <label className="chart-toggle">
          <input type="checkbox" checked={showSingle} onChange={(event) => setShowSingle(event.target.checked)} />
          <i className="legend-swatch single" />
          {t('analysis.chartShowSingle')}
        </label>
        <label className="chart-toggle">
          <input type="checkbox" checked={showDual} onChange={(event) => setShowDual(event.target.checked)} />
          <i className="legend-swatch dual" />
          {t('analysis.chartShowDual')}
        </label>
        <span className="chart-export">
          <button type="button" onClick={downloadPng}>{t('analysis.chartExportPng')}</button>
          <button type="button" onClick={downloadSvg}>{t('analysis.chartExportSvg')}</button>
        </span>
      </div>
    </div>
  )
}
