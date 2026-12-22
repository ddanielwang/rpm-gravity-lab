import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { useI18n } from '../i18n'
import {
  buildExperimentReport,
  buildExperimentReportCsv,
  buildExperimentReportExtension,
  buildExperimentReportMarkdown,
  buildRecommendations,
  classificationLabel,
  classificationNote,
  formatCentrifugeParts,
  formatDurationParts,
  formatOffset,
  formatOmegaParts,
  formatRatio,
  formatSmgParts,
  strategyGroupLabel,
  strategyModeLabel,
  strategyName,
  type ExperimentReportData,
  type ExperimentSource,
  type ExperimentStrategy,
  type StrategyClass,
} from '../experimentReport'
import type { SimulationData } from '../physics/simulation'
import { createReport, downloadText, reportFilename, reportToJson } from '../report'
import type { DualConfig, GlobalConfig, LiveStats, SingleConfig } from '../types'
import { Icon } from './Icon'
import { Badge } from './ui'

interface ExperimentReportModalProps {
  open: boolean
  onClose: () => void
  global: GlobalConfig
  singleConfig: SingleConfig
  dualConfig: DualConfig
  currentSingle: SimulationData
  currentDual: SimulationData
  currentTime: number
  liveStats: { single: LiveStats; dual: LiveStats }
}

const SOURCES: ExperimentSource[] = ['current', 'preset', 'literature']

const CLASS_TONE: Record<StrategyClass, 'green' | 'amber' | 'red'> = {
  micro: 'green',
  hypo: 'amber',
  risk: 'red',
}

export function ExperimentReportModal({
  open,
  onClose,
  global,
  singleConfig,
  dualConfig,
  currentSingle,
  currentDual,
  currentTime,
  liveStats,
}: ExperimentReportModalProps) {
  const i18n = useI18n()
  const { t, num, locale, dateTime } = i18n
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const onCloseRef = useRef(onClose)
  const builtKeyRef = useRef<string | null>(null)
  const [data, setData] = useState<ExperimentReportData | null>(null)
  const [building, setBuilding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exportStatus, setExportStatus] = useState<string | null>(null)

  const dataKey = useMemo(
    () =>
      JSON.stringify({
        global,
        singleConfig,
        dualConfig,
        single: [currentSingle.sampleCount, currentSingle.dt, currentSingle.finalResidual],
        dual: [currentDual.sampleCount, currentDual.dt, currentDual.finalResidual],
      }),
    [global, singleConfig, dualConfig, currentSingle, currentDual],
  )

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    if (data && builtKeyRef.current === dataKey) return
    setBuilding(true)
    setError(null)
    setData(null)
    const timer = window.setTimeout(() => {
      try {
        const next = buildExperimentReport({
          global,
          singleConfig,
          dualConfig,
          currentSingle,
          currentDual,
        })
        setData(next)
        builtKeyRef.current = dataKey
      } catch (buildError) {
        console.error('Experiment report build failed', buildError)
        setError(buildError instanceof Error ? buildError.message : String(buildError))
      } finally {
        setBuilding(false)
      }
    }, 30)
    return () => window.clearTimeout(timer)
  }, [open, dataKey, global, singleConfig, dualConfig, currentSingle, currentDual])

  useEffect(() => {
    if (!exportStatus) return
    const timer = window.setTimeout(() => setExportStatus(null), 3200)
    return () => window.clearTimeout(timer)
  }, [exportStatus])

  if (!open) return null

  const exportReport = (kind: 'md' | 'csv' | 'json') => {
    if (!data) return
    try {
      const extension = buildExperimentReportExtension(data, i18n)
      if (kind === 'json') {
        const report = createReport(
          {
            global,
            singleConfig,
            dualConfig,
            single: currentSingle,
            dual: currentDual,
            currentTime,
            liveStats,
            experimentReport: extension,
          },
          i18n,
        )
        downloadText(
          reportFilename(t('experiment.filenameJson'), 'json', locale),
          reportToJson(report, i18n),
          'application/json;charset=utf-8',
        )
      } else if (kind === 'md') {
        downloadText(
          reportFilename(t('experiment.filenameMd'), 'md', locale),
          buildExperimentReportMarkdown(data, i18n),
          'text/markdown;charset=utf-8',
        )
      } else {
        const csv = `\uFEFF${buildExperimentReportCsv(data, i18n)}`
        downloadText(
          reportFilename(t('experiment.filenameCsv'), 'csv', locale),
          csv,
          'text/csv;charset=utf-8',
        )
      }
      setExportStatus(
        t('experiment.exported', {
          format: kind === 'md' ? 'Markdown' : kind === 'csv' ? 'CSV' : 'JSON',
        }),
      )
    } catch (exportError) {
      console.error('Experiment report export failed', exportError)
      setExportStatus(t('experiment.exportError'))
    }
  }

  const groups = SOURCES.map((source) => ({
    source,
    rows: data?.strategies.filter((strategy) => strategy.source === source) ?? [],
  })).filter((group) => group.rows.length > 0)

  const hasBroadCoverage =
    data?.strategies.some((strategy) => strategy.coverage >= 60) ?? false
  const recommendations = data ? buildRecommendations(data, i18n) : []

  const strategyCell = (strategy: ExperimentStrategy) => (
    <td className="strategy-cell">
      <div className="strategy-name-line">
        {strategy.isCurrent ? (
          <span className="experiment-current-badge">{t('experiment.currentBadge')}</span>
        ) : null}
        <span className="strategy-name">{strategyName(strategy, t)}</span>
      </div>
      {strategy.source === 'literature' ? (
        <span className="strategy-meta">{t('experiment.literatureBadge')}</span>
      ) : null}
    </td>
  )

  const rowCells = (strategy: ExperimentStrategy) => {
    const outer = formatOmegaParts(strategy.omegaOuterRad, i18n)
    const inner = formatOmegaParts(strategy.omegaInnerRad, i18n)
    const duration = formatDurationParts(strategy.duration, strategy.dt, i18n)
    const offset = formatOffset(strategy.eccentricityMm, i18n)
    const smg = formatSmgParts(strategy.taSMG, i18n)
    const centrifuge = formatCentrifugeParts(strategy.centrifugeG, i18n)
    return (
      <>
        <td>
          {strategy.mode === 'single' ? (
            <span className="experiment-none">—</span>
          ) : (
            <div className="experiment-unit-cell">
              <span className="unit-main">{outer.deg}</span>
              <span className="unit-sub">{outer.rad}</span>
            </div>
          )}
        </td>
        <td>
          <div className="experiment-unit-cell">
            <span className="unit-main">
              {strategy.mode === 'single' ? `ω_Y ${inner.deg}` : inner.deg}
            </span>
            <span className="unit-sub">{inner.rad}</span>
          </div>
        </td>
        <td className="experiment-number">{formatRatio(strategy, i18n)}</td>
        <td>
          <div className="experiment-unit-cell">
            <span className="unit-main">{duration.main}</span>
            <span className="unit-sub">{duration.sub}</span>
          </div>
        </td>
        <td>
          <div className="experiment-unit-cell">
            <span className="unit-main">{offset.main}</span>
            <span className="unit-sub">{offset.sub}</span>
          </div>
        </td>
        <td className="experiment-smg-cell">
          <span className="smg-main">{smg.main}</span>
          <span className="smg-sub">{smg.sub}</span>
        </td>
        <td className="experiment-number">
          {num(strategy.coverage, 1)}
          <span className="experiment-unit-inline">%</span>
        </td>
        <td className="experiment-number">
          {num(strategy.peakMean, 2)}
          <span className="experiment-unit-inline">×</span>
        </td>
        <td>
          <div className="experiment-unit-cell">
            <span className="unit-main">{centrifuge.main}</span>
            <span className="unit-sub">{centrifuge.sub}</span>
          </div>
        </td>
        <td>
          <Badge tone={CLASS_TONE[strategy.classification]}>
            {classificationLabel(strategy, t)}
          </Badge>
        </td>
      </>
    )
  }

  const lowest = data?.highlights.lowest
  const balanced = data?.highlights.balanced
  const riskCount = data?.highlights.riskCount ?? 0
  const centrifugeRiskCount = data?.highlights.centrifugeRiskCount ?? 0

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="modal experiment-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="experiment-report-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-head experiment-modal-head">
          <div className="experiment-head-copy">
            <div className="eyebrow">{t('experiment.subtitle')}</div>
            <h2 id="experiment-report-title">{t('experiment.title')}</h2>
            <p className="experiment-head-sub">{t('experiment.heroBody')}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label={t('experiment.close')}
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="experiment-toolbar">
          <div className="experiment-toolbar-meta">
            <Badge tone="teal">{t('experiment.idealBadge')}</Badge>
            <span className="experiment-toolbar-count">
              {data
                ? t('experiment.strategyCount', { count: num(data.strategies.length, 0) })
                : t('experiment.buildingShort')}
            </span>
            {exportStatus ? (
              <span className="experiment-export-status" role="status">
                <Icon name="check" size={12} />
                {exportStatus}
              </span>
            ) : null}
          </div>
          <div className="experiment-export-group">
            <button
              type="button"
              className="experiment-export-button"
              onClick={() => exportReport('md')}
              disabled={building || !data}
              title={t('experiment.exportMdHint')}
            >
              <Icon name="file" size={14} />
              {t('experiment.exportMd')}
            </button>
            <button
              type="button"
              className="experiment-export-button"
              onClick={() => exportReport('csv')}
              disabled={building || !data}
              title={t('experiment.exportCsvHint')}
            >
              <Icon name="grid" size={14} />
              {t('experiment.exportCsv')}
            </button>
            <button
              type="button"
              className="experiment-export-button primary"
              onClick={() => exportReport('json')}
              disabled={building || !data}
              title={t('experiment.exportJsonHint')}
            >
              <Icon name="download" size={14} />
              {t('experiment.exportJson')}
            </button>
          </div>
        </div>

        <div className="modal-body experiment-body">
          <section className="experiment-scope">
            <div className="experiment-scope-head">
              <div>
                <h3>{t('experiment.assumptionsTitle')}</h3>
                <p>{t('experiment.heroTitle')}</p>
              </div>
              <span className="experiment-scope-date">
                {data ? dateTime(new Date(data.generatedAt)) : ''}
              </span>
            </div>
            <ul className="experiment-assumptions">
              <li>{t('experiment.assumptionRigid')}</li>
              <li>{t('experiment.assumptionNoHardware')}</li>
              <li>{t('experiment.assumptionNoBio')}</li>
              <li>{t('experiment.assumptionSmg')}</li>
              <li>{t('experiment.assumptionCoverage')}</li>
              <li>{t('experiment.assumptionOffset')}</li>
            </ul>
            <p className="experiment-baseline-note">{t('experiment.baselineNote')}</p>
            <p className="experiment-baseline-note">{t('experiment.literatureNote')}</p>
            <p className="experiment-reference">
              <strong>{t('experiment.referenceShort')}</strong> {t('experiment.reference')}
            </p>
          </section>

          {building ? (
            <div className="experiment-loading" role="status" aria-live="polite">
              <span className="mini-spinner" />
              <h3>{t('experiment.building')}</h3>
              <p>{t('experiment.buildingSub')}</p>
            </div>
          ) : error ? (
            <div className="experiment-error">
              <Icon name="alert" size={18} />
              <p>{t('experiment.buildError')}</p>
            </div>
          ) : data ? (
            <>
              <section className="experiment-kpis">
                <div className="experiment-kpi">
                  <span className="experiment-kpi-label">{t('experiment.kpiLowest')}</span>
                  <strong>{lowest ? strategyName(lowest, t) : '—'}</strong>
                  <span className="experiment-kpi-value">
                    {lowest
                      ? `${strategyModeLabel(lowest, t)} · ${formatSmgParts(lowest.taSMG, i18n).main} · ${num(lowest.coverage, 1)}%`
                      : '—'}
                  </span>
                </div>
                <div className="experiment-kpi">
                  <span className="experiment-kpi-label">
                    {hasBroadCoverage
                      ? t('experiment.kpiBalanced')
                      : t('experiment.kpiWidest')}
                  </span>
                  <strong>{balanced ? strategyName(balanced, t) : '—'}</strong>
                  <span className="experiment-kpi-value">
                    {balanced
                      ? `${strategyModeLabel(balanced, t)} · ${formatSmgParts(balanced.taSMG, i18n).main} · ${num(balanced.coverage, 1)}%`
                      : '—'}
                  </span>
                </div>
                <div className="experiment-kpi">
                  <span className="experiment-kpi-label">{t('experiment.kpiRisk')}</span>
                  <strong>{t('experiment.kpiRiskValue', { count: num(riskCount, 0) })}</strong>
                  <span className="experiment-kpi-value">
                    {t('experiment.kpiRiskSub', { count: num(centrifugeRiskCount, 0) })}
                  </span>
                </div>
              </section>

              <div className="experiment-table-heading">
                <div>
                  <h3>{t('experiment.matrixTitle')}</h3>
                  <p>{t('experiment.tableHint')}</p>
                </div>
                <span className="experiment-smg-note">{t('experiment.smgFootnote')}</span>
              </div>

              <div className="experiment-table-wrap">
                <table className="experiment-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('experiment.tableStrategy')}</th>
                      <th scope="col">{t('experiment.tableMode')}</th>
                      <th scope="col">{t('experiment.tableOuter')}</th>
                      <th scope="col">{t('experiment.tableInner')}</th>
                      <th scope="col">{t('experiment.tableRatio')}</th>
                      <th scope="col">{t('experiment.tableDuration')}</th>
                      <th scope="col">{t('experiment.tableOffset')}</th>
                      <th scope="col" title={t('experiment.smgFootnote')}>
                        {t('experiment.tableSmg')}
                      </th>
                      <th scope="col">{t('experiment.tableCoverage')}</th>
                      <th scope="col">{t('experiment.tablePeakMean')}</th>
                      <th scope="col">{t('experiment.tableCentrifuge')}</th>
                      <th scope="col">{t('experiment.tableClass')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((group) => (
                      <FragmentGroup
                        key={group.source}
                        source={group.source}
                        rows={group.rows}
                        t={t}
                        strategyCell={strategyCell}
                        rowCells={rowCells}
                      />
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="experiment-cards">
                {groups.map((group) => (
                  <section className="experiment-card-group" key={group.source}>
                    <h4>
                      {strategyGroupLabel(group.source, t)}
                      <span>{group.rows.length}</span>
                    </h4>
                    <div className="experiment-card-list">
                      {group.rows.map((strategy) => {
                        const outer = formatOmegaParts(strategy.omegaOuterRad, i18n)
                        const inner = formatOmegaParts(strategy.omegaInnerRad, i18n)
                        const duration = formatDurationParts(strategy.duration, strategy.dt, i18n)
                        const offset = formatOffset(strategy.eccentricityMm, i18n)
                        const smg = formatSmgParts(strategy.taSMG, i18n)
                        const centrifuge = formatCentrifugeParts(strategy.centrifugeG, i18n)
                        return (
                          <article
                            className={`experiment-card ${strategy.isCurrent ? 'is-current' : ''}`}
                            key={strategy.id}
                            data-strategy-id={strategy.id}
                            data-source={strategy.source}
                            data-mode={strategy.mode}
                            data-tasm={strategy.taSMG}
                            data-coverage={strategy.coverage}
                            data-centrifuge={strategy.centrifugeMg}
                            data-classification={strategy.classification}
                          >
                            <div className="experiment-card-head">
                              <div className="experiment-card-title">
                                {strategy.isCurrent ? (
                                  <span className="experiment-current-badge">
                                    {t('experiment.currentBadge')}
                                  </span>
                                ) : null}
                                <strong>{strategyName(strategy, t)}</strong>
                              </div>
                              <Badge tone={CLASS_TONE[strategy.classification]}>
                                {classificationLabel(strategy, t)}
                              </Badge>
                            </div>
                            <div className="experiment-card-sub">
                              {strategyModeLabel(strategy, t)}
                              {strategy.source === 'literature'
                                ? ` · ${t('experiment.literatureBadge')}`
                                : ''}
                            </div>
                            <dl className="experiment-card-grid">
                              <div>
                                <dt>{t('experiment.tableOuter')}</dt>
                                <dd>
                                  {strategy.mode === 'single'
                                    ? '—'
                                    : `${outer.deg} · ${outer.rad}`}
                                </dd>
                              </div>
                              <div>
                                <dt>{t('experiment.tableInner')}</dt>
                                <dd>
                                  {strategy.mode === 'single' ? 'ω_Y ' : ''}
                                  {inner.deg} · {inner.rad}
                                </dd>
                              </div>
                              <div>
                                <dt>{t('experiment.tableRatio')}</dt>
                                <dd>{formatRatio(strategy, i18n)}</dd>
                              </div>
                              <div>
                                <dt>{t('experiment.tableDuration')}</dt>
                                <dd>
                                  {duration.main} · {duration.sub}
                                </dd>
                              </div>
                              <div>
                                <dt>{t('experiment.tableOffset')}</dt>
                                <dd>
                                  {offset.main} · {offset.sub}
                                </dd>
                              </div>
                              <div>
                                <dt>{t('experiment.tableSmg')}</dt>
                                <dd>
                                  <span className="smg-main">{smg.main}</span>
                                  <span className="smg-sub">{smg.sub}</span>
                                </dd>
                              </div>
                              <div>
                                <dt>{t('experiment.tableCoverage')}</dt>
                                <dd>{num(strategy.coverage, 1)}%</dd>
                              </div>
                              <div>
                                <dt>{t('experiment.tablePeakMean')}</dt>
                                <dd>{num(strategy.peakMean, 2)}×</dd>
                              </div>
                              <div>
                                <dt>{t('experiment.tableCentrifuge')}</dt>
                                <dd>
                                  {centrifuge.main}
                                  <span className="smg-sub">{centrifuge.sub}</span>
                                </dd>
                              </div>
                            </dl>
                          </article>
                        )
                      })}
                    </div>
                  </section>
                ))}
              </div>

              <p className="experiment-footnote">{t('experiment.singleAxisYNote')}</p>
              <p className="experiment-footnote">{t('experiment.classNote')}</p>

              <section className="experiment-legend">
                <h3>{t('experiment.classLegendTitle')}</h3>
                <div className="experiment-legend-grid">
                  {(['micro', 'hypo', 'risk'] as StrategyClass[]).map((code) => (
                    <div key={code} className={`experiment-legend-item tone-${code}`}>
                      <Badge tone={CLASS_TONE[code]}>
                        {code === 'micro'
                          ? t('experiment.classMicro')
                          : code === 'hypo'
                            ? t('experiment.classHypo')
                            : t('experiment.classRisk')}
                      </Badge>
                      <p>{classificationNote(code, t)}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="experiment-recommendations">
                <h3>{t('experiment.recommendTitle')}</h3>
                <ul>
                  {recommendations.map((recommendation) => (
                    <li key={recommendation}>{recommendation}</li>
                  ))}
                </ul>
              </section>

              <p className="experiment-footer-note">{t('experiment.footer')}</p>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function FragmentGroup({
  source,
  rows,
  t,
  strategyCell,
  rowCells,
}: {
  source: ExperimentSource
  rows: ExperimentStrategy[]
  t: ReturnType<typeof useI18n>['t']
  strategyCell: (strategy: ExperimentStrategy) => ReactElement
  rowCells: (strategy: ExperimentStrategy) => ReactElement
}) {
  return (
    <>
      <tr className="experiment-group-row">
        <td colSpan={12}>
          <span>{strategyGroupLabel(source, t)}</span>
          <span className="experiment-group-count">{rows.length}</span>
        </td>
      </tr>
      {rows.map((strategy) => (
        <tr
          key={strategy.id}
          className={`experiment-row ${strategy.isCurrent ? 'is-current' : ''}`}
          data-strategy-id={strategy.id}
          data-source={strategy.source}
          data-mode={strategy.mode}
          data-tasm={strategy.taSMG}
          data-coverage={strategy.coverage}
          data-centrifuge={strategy.centrifugeMg}
          data-classification={strategy.classification}
        >
          {strategyCell(strategy)}
          <td>{strategyModeLabel(strategy, t)}</td>
          {rowCells(strategy)}
        </tr>
      ))}
    </>
  )
}
