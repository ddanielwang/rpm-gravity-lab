import { useId, useMemo, useState } from 'react'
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


export function ResidualChart({
  single,
  dual,
  duration,
  currentTime,
}: ResidualChartProps) {
  const { t, num } = useI18n()
  const id = useId().replace(/:/g, '')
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
      </div>
    </div>
  )
}
