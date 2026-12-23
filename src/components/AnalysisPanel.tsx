import { useMemo, useState } from 'react'
import { useI18n } from '../i18n'
import {
  centrifugalForDual,
  centrifugalForSingle,
  residualAtTime,
  tailResidualMean,
  type SimulationData,
} from '../physics/simulation'
import { buildWarnings, getVerdict, localizeWarning } from '../warnings'
import type { DualConfig, GlobalConfig, LiveStats, SingleConfig } from '../types'
import { Icon } from './Icon'
import { Badge, Collapsible, InfoTip } from './ui'
import { ResidualChart } from './ResidualChart'

interface AnalysisPanelProps {
  single: SimulationData
  dual: SimulationData
  global: GlobalConfig
  singleConfig: SingleConfig
  dualConfig: DualConfig
  currentTime: number
  duration: number
  liveStats: { single: LiveStats; dual: LiveStats }
  computing: boolean
  onOpenReport: () => void
}

export function AnalysisPanel({
  single,
  dual,
  global,
  singleConfig,
  dualConfig,
  currentTime,
  duration,
  liveStats,
  computing,
  onOpenReport,
}: AnalysisPanelProps) {
  const { t, num } = useI18n()
  const [showAllWarnings, setShowAllWarnings] = useState(false)

  // At the exact end of the run, source live cells from the final precomputed
  // statistics. This removes a one-refresh lag between the timeline and table.
  const endEpsilon = Math.max(1e-6, Math.max(single.dt, dual.dt) * 0.5)
  const atEnd = currentTime >= duration - endEpsilon
  const singleLiveStats = atEnd ? single.finalStats : liveStats.single
  const dualLiveStats = atEnd ? dual.finalStats : liveStats.dual
  const singleResidual = atEnd ? single.finalResidual : residualAtTime(single, currentTime)
  const dualResidual = atEnd ? dual.finalResidual : residualAtTime(dual, currentTime)
  const singleTail = useMemo(() => tailResidualMean(single), [single])
  const dualTail = useMemo(() => tailResidualMean(dual), [dual])
  const tailStatus = [singleTail, dualTail].some((tail) => tail.status === 'short')
    ? t('analysis.tailShort')
    : [singleTail, dualTail].some((tail) => tail.status === 'no-period')
      ? t('analysis.tailNoPeriod')
      : t('analysis.tailOk')
  const singleCentrifuge = centrifugalForSingle(singleConfig, global.eccentricityMm)
  const dualCentrifuge = centrifugalForDual(dualConfig, global.eccentricityMm)
  const dualResidualAboveSingle = dual.finalResidual > single.finalResidual + 5e-4

  const maxOmegaDeg =
    (Math.max(
      Math.abs(single.meta.omega ?? 0),
      Math.abs(dual.meta.omega1 ?? 0),
      Math.abs(dual.meta.omega2 ?? 0),
    ) *
      180) /
    Math.PI
  const effectiveDt = Math.max(single.dt, dual.dt)
  const stepDeg = maxOmegaDeg * effectiveDt
  const samplingTone = stepDeg > 5 ? 'critical' : stepDeg > 2 ? 'warning' : 'good'
  const samplingLabel =
    samplingTone === 'critical'
      ? t('analysis.samplingCritical')
      : samplingTone === 'warning'
        ? t('analysis.samplingCoarse')
        : t('analysis.samplingFine')

  const rawWarnings = useMemo(
    () => buildWarnings(single, dual, { global, single: singleConfig, dual: dualConfig }),
    [single, dual, global, singleConfig, dualConfig],
  )
  const warnings = useMemo(
    () => rawWarnings.map((warning) => localizeWarning(warning, t, num)),
    [rawWarnings, t, num],
  )

  const coverageGain = dual.finalStats.coverage - single.finalStats.coverage
  const verdict = getVerdict(dual.finalStats.coverage, dual.finalResidual)
  const verdictLabel =
    verdict === 'good'
      ? t('analysis.verdictGood')
      : verdict === 'limited'
        ? t('analysis.verdictLimited')
        : t('analysis.verdictWeak')
  const verdictHeadline =
    verdict === 'good'
      ? t('analysis.verdictGoodHead')
      : verdict === 'limited'
        ? t('analysis.verdictLimitedHead')
        : t('analysis.verdictWeakHead')
  const gainText =
    coverageGain > 0.05
      ? t('analysis.verdictGain', { value: num(coverageGain, 1) })
      : t('analysis.verdictNoGain')
  const visibleWarnings = showAllWarnings ? warnings : warnings.slice(0, 5)
  const criticalCount = warnings.filter((warning) => warning.severity === 'critical').length

  const severityIcon = (severity: string) => {
    if (severity === 'critical' || severity === 'warning') return 'alert' as const
    if (severity === 'good') return 'check' as const
    return 'info' as const
  }

  const finalValue = (value: string) => (
    <span className="metric-final">
      {t('common.final')} {value}
    </span>
  )

  return (
    <aside className="analysis-panel panel" aria-label={t('analysis.panelTitle')}>
      <div className="panel-header analysis-header">
        <div>
          <div className="eyebrow">{t('analysis.panelSub')}</div>
          <h2 className="panel-title">{t('analysis.panelTitle')}</h2>
        </div>
        <Badge tone={criticalCount > 0 ? 'red' : 'green'} dot>
          {criticalCount > 0
            ? t('analysis.criticalCount', { value: criticalCount })
            : t('analysis.liveDot')}
        </Badge>
      </div>

      <div className="analysis-scroll">
        <section className={`verdict-card tone-${verdict}`}>
          <div className="verdict-top">
            <Badge tone={verdict === 'good' ? 'green' : verdict === 'limited' ? 'amber' : 'red'}>
              {verdictLabel}
            </Badge>
            <span className="verdict-kicker">{t('analysis.finalForecast')}</span>
          </div>
          <h3>{verdictHeadline}</h3>
          <p>
            {t('analysis.verdictBody', {
              dual: num(dual.finalStats.coverage, 1),
              gain: gainText,
              residual: num(dual.finalResidual, 3),
            })}
          </p>
          <div className="verdict-stats">
            <div>
              <span>{t('analysis.coverage')}</span>
              <strong>{num(dual.finalStats.coverage, 1)}%</strong>
            </div>
            <div>
              <span>{t('analysis.finalResidual')}</span>
              <strong>{num(dual.finalResidual, 3)} g</strong>
            </div>
            <div>
              <span>{t('analysis.comparisonGain')}</span>
              <strong className={coverageGain >= 0 ? 'positive' : 'negative'}>
                {coverageGain >= 0 ? '+' : ''}
                {num(coverageGain, 1)} pp
              </strong>
            </div>
          </div>
        </section>

        <section className="analysis-section">
          <div className="analysis-section-head">
            <div>
              <h3>
                <span className="live-pulse" />
                {t('analysis.liveDiag')}
              </h3>
              <p>{t('analysis.liveDiagSub')}</p>
            </div>
            <span className="playhead-chip">
              {t('analysis.atPlayhead', { value: num(currentTime, 1) })}
            </span>
          </div>

          <div className="metric-table">
            <div className="metric-head">
              <span>{t('analysis.tableMetric')}</span>
              <span className="single-col">{t('common.single')}</span>
              <span className="dual-col">{t('common.dual')}</span>
            </div>

            <div className="metric-row">
              <div className="metric-label">
                <span>{t('analysis.coverage')}</span>
                <InfoTip text={t('analysis.metricHelpCoverage')} />
              </div>
              <div className="metric-cell single-col">
                <strong>{num(singleLiveStats.coverage, 1)}%</strong>
                {finalValue(`${num(single.finalStats.coverage, 1)}%`)}
              </div>
              <div className="metric-cell dual-col">
                <strong>{num(dualLiveStats.coverage, 1)}%</strong>
                {finalValue(`${num(dual.finalStats.coverage, 1)}%`)}
              </div>
            </div>

            <div className="metric-row">
              <div className="metric-label">
                <span>{t('analysis.maxDwell')}</span>
                <InfoTip text={t('analysis.metricHelpDwell')} />
              </div>
              <div className="metric-cell single-col">
                <strong>
                  {num(singleLiveStats.maxDwell, 2)} <small>s</small>
                </strong>
                {finalValue(`${num(single.finalStats.maxDwell, 2)} s`)}
              </div>
              <div className="metric-cell dual-col">
                <strong>
                  {num(dualLiveStats.maxDwell, 2)} <small>s</small>
                </strong>
                {finalValue(`${num(dual.finalStats.maxDwell, 2)} s`)}
              </div>
            </div>

            <div className="metric-row">
              <div className="metric-label">
                <span>{t('analysis.peakMean')}</span>
                <InfoTip text={t('analysis.metricHelpPeak')} />
              </div>
              <div className="metric-cell single-col">
                <strong>{num(singleLiveStats.peakMean, 2)}×</strong>
                {finalValue(`${num(single.finalStats.peakMean, 2)}×`)}
              </div>
              <div className="metric-cell dual-col">
                <strong>{num(dualLiveStats.peakMean, 2)}×</strong>
                {finalValue(`${num(dual.finalStats.peakMean, 2)}×`)}
              </div>
            </div>

            <div className="metric-row">
              <div className="metric-label">
                <span>{t('analysis.residual')}</span>
                <InfoTip text={t('analysis.metricHelpResidual')} />
              </div>
              <div className="metric-cell single-col">
                <strong>
                  {num(singleResidual, 3)} <small>g</small>
                </strong>
                {finalValue(`${num(single.finalResidual, 3)} g`)}
              </div>
              <div className="metric-cell dual-col">
                <strong>
                  {num(dualResidual, 3)} <small>g</small>
                </strong>
                {finalValue(`${num(dual.finalResidual, 3)} g`)}
              </div>
            </div>
          </div>

          <div className="tail-metric" aria-label={t('analysis.tailMean')}>
            <div className="tail-head">
              <span>{t('analysis.tailMean')}</span>
              <InfoTip text={t('analysis.tailHelp')} />
            </div>
            <div className="tail-values">
              <span className="single-dot" />
              <strong>{singleTail.value === null ? '—' : `${num(singleTail.value * 1000, 2)} mg`}</strong>
              <span className="dual-dot" />
              <strong>{dualTail.value === null ? '—' : `${num(dualTail.value * 1000, 2)} mg`}</strong>
            </div>
            <span className="tail-status">{tailStatus}</span>
          </div>

          <div className="micro-stats">
            <div className="micro-stat">
              <span>
                {t('analysis.centrifuge')}
                <InfoTip text={t('analysis.centrifugeHelp')} />
              </span>
              <div className="micro-pair">
                <span className="single-dot" />
                <strong>{num(singleCentrifuge * 1000, 2)} mg</strong>
                <span className="dual-dot" />
                <strong>{num(dualCentrifuge * 1000, 2)} mg</strong>
              </div>
              <span className="micro-sub">
                {num(singleCentrifuge, 6)} g · {num(dualCentrifuge, 4)} g
              </span>
            </div>
            <div className={`micro-stat step-tone-${samplingTone}`}>
              <span>
                {t('analysis.sampleStep')}
                <InfoTip text={t('analysis.sampleStepHelp')} />
              </span>
              <div className="micro-pair">
                <Badge tone={samplingTone === 'critical' ? 'red' : samplingTone === 'warning' ? 'amber' : 'green'}>
                  {samplingLabel}
                </Badge>
                <strong>{num(stepDeg, 2)}°</strong>
              </div>
            </div>
          </div>

          <div className="pole-note">
            <Icon name="info" size={13} />
            <p>{t('analysis.poleNote')}</p>
          </div>
        </section>

        <section className="analysis-section chart-section">
          <div className="chart-head">
            <div>
              <h3>{t('analysis.chartTitle')}</h3>
              <p>{t('analysis.chartSub')}</p>
            </div>
            <div className="chart-legend">
              <span className="legend-item">
                <i className="legend-swatch single" />
                {t('analysis.chartLegendSingle')}
              </span>
              <span className="legend-item">
                <i className="legend-swatch dual" />
                {t('analysis.chartLegendDual')}
              </span>
            </div>
          </div>
          <ResidualChart
            single={single}
            dual={dual}
            duration={duration}
            currentTime={currentTime}
          />
          <div className="chart-note">
            <Icon name="info" size={13} />
            <p>{t('analysis.chartFiniteNote')}</p>
          </div>
          {dualResidualAboveSingle ? (
            <div className="chart-note warning">
              <Icon name="info" size={13} />
              <p>
                {t('analysis.dualHigherNote', {
                  dual: num(dual.finalResidual, 3),
                  single: num(single.finalResidual, 3),
                })}
              </p>
            </div>
          ) : null}
        </section>

        <Collapsible
          title={t('analysis.warnings')}
          subtitle={`${t('analysis.warningsSub')} · ${t('analysis.warningCount', { value: warnings.length })}`}
          defaultOpen
          icon="alert"
        >
          <div className="warning-list">
            {visibleWarnings.map((warning, index) => (
              <div
                key={`${warning.title}-${index}`}
                className={`warning-item severity-${warning.severity}`}
              >
                <span className="warning-icon">
                  <Icon name={severityIcon(warning.severity)} size={15} />
                </span>
                <div>
                  <strong>{warning.title}</strong>
                  <p>{warning.detail}</p>
                </div>
              </div>
            ))}
            {warnings.length === 0 ? <p className="empty-note">{t('analysis.noWarnings')}</p> : null}
            {warnings.length > 5 ? (
              <button
                type="button"
                className="show-more"
                onClick={() => setShowAllWarnings((value) => !value)}
              >
                {showAllWarnings ? t('common.readLess') : `${t('common.readMore')} (+${warnings.length - 5})`}
                <Icon name="chevron" size={13} className={showAllWarnings ? 'flip' : ''} />
              </button>
            ) : null}
          </div>
        </Collapsible>

        <Collapsible
          title={t('analysis.methodToggle')}
          subtitle={t('analysis.methodSub')}
          icon="info"
        >
          <p className="method-body">{t('analysis.methodBody')}</p>
          <p className="method-body">{t('analysis.methodBody2')}</p>
        </Collapsible>

        <section className="export-card report-card">
          <div className="export-head">
            <div>
              <span className="report-card-badge">{t('experiment.idealBadge')}</span>
              <h3>{t('experiment.title')}</h3>
              <p>{t('experiment.openSub')}</p>
            </div>
            <Icon name="chart" size={18} />
          </div>
          <div className="export-actions">
            <button
              type="button"
              className="export-button primary"
              onClick={onOpenReport}
              disabled={computing}
            >
              <Icon name="chart" size={15} />
              {t('experiment.openButton')}
            </button>
          </div>
          <p className="export-hint">{t('experiment.openHint')}</p>
        </section>

        <p className="analysis-footer">
          <Icon name="info" size={12} />
          {t('analysis.footerNote')}
        </p>
      </div>
    </aside>
  )
}
