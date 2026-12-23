import type { I18nValue } from './i18n'
import { fromRadPerSec, unitLabel } from './presets'
import {
  centrifugalForDual,
  centrifugalForSingle,
  residualAtTime,
  type SimulationData,
} from './physics/simulation'
import { buildWarnings, getVerdict, localizeWarning } from './warnings'
import type {
  DualConfig,
  GlobalConfig,
  LiveStats,
  PhysicsWarning,
  SingleConfig,
} from './types'

export interface ExperimentStrategyJson {
  strategy_id: string
  source: 'current' | 'preset' | 'literature'
  preset_id: string | null
  mode: 'single' | 'dual'
  name: string
  is_current: boolean
  omega_outer_deg_s: number
  omega_outer_rad_s: number
  omega_inner_deg_s: number
  omega_inner_rad_s: number
  ratio_gamma: number | null
  single_target_angle_deg: number | null
  duration_s: number
  dt_s: number
  eccentricity_mm: number
  eccentricity_cm: number
  neighborhood_deg: number
  taSMG_g: number
  taSMG_mg: number
  taSMG_scientific: string
  coverage_pct: number
  peak_mean: number
  max_dwell_s: number
  centrifuge_g: number
  centrifuge_mg: number
  classification_code: 'micro' | 'hypo' | 'risk'
  classification_label: string
  sample_count: number
  sample_cap_engaged: boolean
}

export interface ExperimentReportExtension {
  schema: 'rpm-gravity-lab-experiment-report/1.0'
  generatedAt: string
  assumptions: string[]
  reference: string
  baseline_note: string
  literature_note: string
  single_axis_note: string
  class_note: string
  footer: string
  classification_legend: Array<{
    code: 'micro' | 'hypo' | 'risk'
    label: string
    note: string
  }>
  strategies: ExperimentStrategyJson[]
  recommendations: string[]
}

interface ReportInput {
  global: GlobalConfig
  singleConfig: SingleConfig
  dualConfig: DualConfig
  single: SimulationData
  dual: SimulationData
  currentTime: number
  liveStats: { single: LiveStats; dual: LiveStats }
  experimentReport?: ExperimentReportExtension
}

export interface RpmReport {
  schema: 'rpm-gravity-lab/1.0'
  generatedAt: string
  locale: string
  language: string
  playhead_s: number
  experiment: {
    duration_s: number
    requestedDt_s: number
    effectiveDt_s: number
    sampleCount: number
    eccentricity_mm: number
    neighborhood_deg: number
    angularUnit: string
    sampleCapEngaged: boolean
  }
  singleAxis: {
    description: string
    inputMode: string
    inputModeLabel: string
    direction: string
    directionLabel: string
    targetAngle_deg: number
    omega_rad_s: number
    omega_display: number
    omega_unit: string
    activeSpin_s: number
    finalTurns: number
    final: {
      coverage_pct: number
      maxDwell_s: number
      peakMean: number
      residual_g: number
      centrifuge_g: number
      centrifuge_mg: number
    }
    atPlayhead: {
      time_s: number
      coverage_pct: number
      maxDwell_s: number
      peakMean: number
      residual_g: number
    }
  }
  dualAxis: {
    description: string
    speedMode: string
    speedModeLabel: string
    ratio: number
    omega1_rad_s: number
    omega2_rad_s: number
    omega1_display: number
    omega2_display: number
    omega_unit: string
    outerTurns: number
    innerTurns: number
    final: {
      coverage_pct: number
      maxDwell_s: number
      peakMean: number
      residual_g: number
      centrifuge_g: number
      centrifuge_mg: number
    }
    atPlayhead: {
      time_s: number
      coverage_pct: number
      maxDwell_s: number
      peakMean: number
      residual_g: number
    }
  }
  comparison: {
    coverageGain_pp: number
    residualDelta_g: number
    verdict: string
    verdictCode: string
  }
  warnings: Array<{
    code: string
    severity: string
    severityLabel: string
    title: string
    detail: string
  }>
  summary: string[]
  note: string
  experimentReport?: ExperimentReportExtension
}

function warningList(
  global: GlobalConfig,
  singleConfig: SingleConfig,
  dualConfig: DualConfig,
  single: SimulationData,
  dual: SimulationData,
): PhysicsWarning[] {
  return buildWarnings(single, dual, { global, single: singleConfig, dual: dualConfig })
}

export function createReport(input: ReportInput, i18n: I18nValue): RpmReport {
  const { t, num, locale, localeTag } = i18n
  const { global, singleConfig, dualConfig, single, dual } = input
  const rawWarnings = warningList(global, singleConfig, dualConfig, single, dual)
  const warnings = rawWarnings.map((warning) => {
    const localized = localizeWarning(warning, t, num)
    return {
      code: warning.code,
      severity: warning.severity,
      severityLabel: t(`severity.${warning.severity}`),
      title: localized.title,
      detail: localized.detail,
    }
  })
  const coverageGain = dual.finalStats.coverage - single.finalStats.coverage
  const residualDelta = dual.finalResidual - single.finalResidual
  const verdictCode = getVerdict(dual.finalStats.coverage, dual.finalResidual)
  const verdict =
    verdictCode === 'good'
      ? t('analysis.verdictGood')
      : verdictCode === 'limited'
        ? t('analysis.verdictLimited')
        : t('analysis.verdictWeak')
  const unit = global.unit
  const singleOmega = fromRadPerSec(singleConfig.omega, unit)
  const dualOmega2 =
    dualConfig.speedMode === 'ratio'
      ? dualConfig.omega1 * dualConfig.ratio
      : dualConfig.omega2
  const singleCentrifuge = centrifugalForSingle(singleConfig, global.eccentricityMm)
  const dualCentrifuge = centrifugalForDual(dualConfig, global.eccentricityMm)
  const endEpsilon = Math.max(1e-6, Math.max(single.dt, dual.dt) * 0.5)
  const atEnd = input.currentTime >= global.duration - endEpsilon
  const singleLive = atEnd ? single.finalStats : input.liveStats.single
  const dualLive = atEnd ? dual.finalStats : input.liveStats.dual
  const currentResidualSingle = atEnd ? single.finalResidual : residualAtTime(single, input.currentTime)
  const currentResidualDual = atEnd ? dual.finalResidual : residualAtTime(dual, input.currentTime)

  const summary: string[] = [
    t('report.summarySingle', {
      coverage: num(single.finalStats.coverage, 1),
      dwell: num(single.finalStats.maxDwell, 2),
      residual: num(single.finalResidual, 3),
    }),
    t('report.summaryDual', {
      coverage: num(dual.finalStats.coverage, 1),
      dwell: num(dual.finalStats.maxDwell, 2),
      residual: num(dual.finalResidual, 3),
    }),
    t('report.summaryCompare', {
      gain: `${coverageGain >= 0 ? '+' : ''}${num(coverageGain, 1)}`,
      delta: `${residualDelta >= 0 ? '+' : ''}${num(residualDelta, 3)}`,
    }),
    t('report.summaryVerdict', { verdict }),
    t('report.summaryNotes', { count: warnings.length }),
  ]
  for (const warning of warnings) {
    if (warning.severity === 'critical' || warning.severity === 'warning') {
      summary.push(`${warning.title}: ${warning.detail}`)
    }
  }

  return {
    schema: 'rpm-gravity-lab/1.0',
    generatedAt: new Date().toISOString(),
    locale: localeTag,
    language: locale,
    playhead_s: input.currentTime,
    experiment: {
      duration_s: global.duration,
      requestedDt_s: single.meta.requestedDt,
      effectiveDt_s: Math.max(single.dt, dual.dt),
      sampleCount: Math.max(single.sampleCount, dual.sampleCount),
      eccentricity_mm: global.eccentricityMm,
      neighborhood_deg: global.neighborhoodDeg,
      angularUnit: unitLabel(unit),
      sampleCapEngaged: single.meta.capped || dual.meta.capped,
    },
    singleAxis: {
      description: t('coordinate.singleBody'),
      inputMode: singleConfig.inputMode,
      inputModeLabel:
        singleConfig.inputMode === 'angle' ? t('control.angleMode') : t('control.durationMode'),
      direction: singleConfig.direction,
      directionLabel: singleConfig.direction === 'cw' ? t('control.cw') : t('control.ccw'),
      targetAngle_deg: ((single.meta.targetAngleRad ?? 0) * 180) / Math.PI,
      omega_rad_s: singleConfig.omega,
      omega_display: singleOmega,
      omega_unit: unitLabel(unit),
      activeSpin_s: single.meta.actualActiveDuration ?? 0,
      finalTurns: single.meta.finalTurns ?? 0,
      final: {
        coverage_pct: single.finalStats.coverage,
        maxDwell_s: single.finalStats.maxDwell,
        peakMean: single.finalStats.peakMean,
        residual_g: single.finalResidual,
        centrifuge_g: singleCentrifuge,
        centrifuge_mg: singleCentrifuge * 1000,
      },
      atPlayhead: {
        time_s: input.currentTime,
        coverage_pct: singleLive.coverage,
        maxDwell_s: singleLive.maxDwell,
        peakMean: singleLive.peakMean,
        residual_g: currentResidualSingle,
      },
    },
    dualAxis: {
      description: t('coordinate.dualBody'),
      speedMode: dualConfig.speedMode,
      speedModeLabel:
        dualConfig.speedMode === 'ratio' ? t('control.ratioLinked') : t('control.independent'),
      ratio: dual.meta.ratio ?? dualConfig.ratio,
      omega1_rad_s: dualConfig.omega1,
      omega2_rad_s: dualOmega2,
      omega1_display: fromRadPerSec(dualConfig.omega1, unit),
      omega2_display: fromRadPerSec(dualOmega2, unit),
      omega_unit: unitLabel(unit),
      outerTurns: dual.meta.outerTurns ?? 0,
      innerTurns: dual.meta.innerTurns ?? 0,
      final: {
        coverage_pct: dual.finalStats.coverage,
        maxDwell_s: dual.finalStats.maxDwell,
        peakMean: dual.finalStats.peakMean,
        residual_g: dual.finalResidual,
        centrifuge_g: dualCentrifuge,
        centrifuge_mg: dualCentrifuge * 1000,
      },
      atPlayhead: {
        time_s: input.currentTime,
        coverage_pct: dualLive.coverage,
        maxDwell_s: dualLive.maxDwell,
        peakMean: dualLive.peakMean,
        residual_g: currentResidualDual,
      },
    },
    comparison: {
      coverageGain_pp: coverageGain,
      residualDelta_g: residualDelta,
      verdict,
      verdictCode,
    },
    warnings,
    summary,
    note: t('report.footer'),
    experimentReport: input.experimentReport,
  }
}

export function reportToJson(report: RpmReport, i18n: I18nValue): string {
  return JSON.stringify(
    {
      ...report,
      _localizationNote: i18n.t('report.jsonNote'),
    },
    (_key, value) => {
      if (typeof value !== 'number' || !Number.isFinite(value)) return value
      const abs = Math.abs(value)
      if (abs !== 0 && abs < 1e-4) return Number(value.toPrecision(7))
      return Number(value.toFixed(6))
    },
    2,
  )
}

export function reportToText(report: RpmReport, i18n: I18nValue): string {
  const { t, num, dateTime } = i18n
  const r = report
  const lines: string[] = []
  const divider = '────────────────────────────────────────'
  lines.push(t('report.title'))
  lines.push(divider)
  lines.push(`${t('report.generated')}: ${dateTime(new Date(r.generatedAt))}`)
  lines.push(`${t('report.locale')}: ${r.locale}`)
  lines.push(`${t('report.playhead')}: ${num(r.playhead_s, 2)} s`)
  lines.push('')
  lines.push(t('report.parameters'))
  lines.push(`- ${t('report.duration')}: ${num(r.experiment.duration_s, 1)} s`)
  lines.push(`- ${t('report.dt')}: ${num(r.experiment.requestedDt_s, 4)} s`)
  lines.push(`- ${t('report.effectiveDt')}: ${num(r.experiment.effectiveDt_s, 4)} s`)
  lines.push(`- ${t('report.sampleCount')}: ${num(r.experiment.sampleCount, 0)}`)
  lines.push(`- ${t('report.eccentricity')}: ${num(r.experiment.eccentricity_mm, 1)} mm`)
  lines.push(`- ${t('report.neighborhood')}: ${num(r.experiment.neighborhood_deg, 1)}°`)
  lines.push(`- ${t('report.angularUnit')}: ${r.experiment.angularUnit}`)
  lines.push('')
  lines.push(t('report.singleSection'))
  lines.push(`- ${t('report.inputMode')}: ${r.singleAxis.inputModeLabel}`)
  lines.push(`- ${t('report.direction')}: ${r.singleAxis.directionLabel}`)
  lines.push(`- ${t('report.targetAngle')}: ${num(r.singleAxis.targetAngle_deg, 1)}°`)
  lines.push(
    `- ${t('report.omega')}: ${num(r.singleAxis.omega_display, 3)} ${r.singleAxis.omega_unit} (${num(r.singleAxis.omega_rad_s, 4)} rad/s)`,
  )
  lines.push(`- ${t('report.activeDuration')}: ${num(r.singleAxis.activeSpin_s, 2)} s`)
  lines.push(`- ${t('report.finalTurns')}: ${num(r.singleAxis.finalTurns, 2)}`)
  lines.push(`- ${t('report.coverage')}: ${num(r.singleAxis.final.coverage_pct, 2)}%`)
  lines.push(`- ${t('report.maxDwell')}: ${num(r.singleAxis.final.maxDwell_s, 3)} s`)
  lines.push(`- ${t('report.peakMean')}: ${num(r.singleAxis.final.peakMean, 3)}×`)
  lines.push(`- ${t('report.residual')}: ${num(r.singleAxis.final.residual_g, 4)} g`)
  lines.push(`- ${t('report.centrifuge')}: ${num(r.singleAxis.final.centrifuge_mg, 3)} mg (${num(r.singleAxis.final.centrifuge_g, 5)} g)`)
  lines.push(`- ${t('report.liveCoverage')}: ${num(r.singleAxis.atPlayhead.coverage_pct, 2)}%`)
  lines.push(`- ${t('report.liveResidual')}: ${num(r.singleAxis.atPlayhead.residual_g, 4)} g`)
  lines.push('')
  lines.push(t('report.dualSection'))
  lines.push(`- ${t('control.speedMode')}: ${r.dualAxis.speedModeLabel}`)
  lines.push(`- ${t('report.ratio')}: 1 : ${num(r.dualAxis.ratio, 4)}`)
  lines.push(
    `- ${t('report.omega1')}: ${num(r.dualAxis.omega1_display, 3)} ${r.dualAxis.omega_unit} (${num(r.dualAxis.omega1_rad_s, 4)} rad/s)`,
  )
  lines.push(
    `- ${t('report.omega2')}: ${num(r.dualAxis.omega2_display, 3)} ${r.dualAxis.omega_unit} (${num(r.dualAxis.omega2_rad_s, 4)} rad/s)`,
  )
  lines.push(`- ${t('report.outerTurns')}: ${num(r.dualAxis.outerTurns, 2)}`)
  lines.push(`- ${t('report.innerTurns')}: ${num(r.dualAxis.innerTurns, 2)}`)
  lines.push(`- ${t('report.coverage')}: ${num(r.dualAxis.final.coverage_pct, 2)}%`)
  lines.push(`- ${t('report.maxDwell')}: ${num(r.dualAxis.final.maxDwell_s, 3)} s`)
  lines.push(`- ${t('report.peakMean')}: ${num(r.dualAxis.final.peakMean, 3)}×`)
  lines.push(`- ${t('report.residual')}: ${num(r.dualAxis.final.residual_g, 4)} g`)
  lines.push(`- ${t('report.centrifuge')}: ${num(r.dualAxis.final.centrifuge_mg, 3)} mg (${num(r.dualAxis.final.centrifuge_g, 5)} g)`)
  lines.push(`- ${t('report.liveCoverage')}: ${num(r.dualAxis.atPlayhead.coverage_pct, 2)}%`)
  lines.push(`- ${t('report.liveResidual')}: ${num(r.dualAxis.atPlayhead.residual_g, 4)} g`)
  lines.push('')
  lines.push(t('report.comparisonSection'))
  lines.push(`- ${t('report.coverageGain')}: ${r.comparison.coverageGain_pp >= 0 ? '+' : ''}${num(r.comparison.coverageGain_pp, 2)} pp`)
  lines.push(`- ${t('report.residualDelta')}: ${r.comparison.residualDelta_g >= 0 ? '+' : ''}${num(r.comparison.residualDelta_g, 4)} g`)
  lines.push(`- ${t('report.verdict')}: ${r.comparison.verdict}`)
  lines.push('')
  lines.push(t('report.warningsSection'))
  if (r.warnings.length === 0) {
    lines.push(`- ${t('common.none')}`)
  } else {
    for (const warning of r.warnings) {
      lines.push(`[${warning.severityLabel}] ${warning.title}`)
      lines.push(`  ${warning.detail}`)
    }
  }
  lines.push('')
  lines.push(t('report.summary'))
  for (const item of r.summary) lines.push(`- ${item}`)
  lines.push('')
  lines.push(t('report.textNote'))
  lines.push(r.note)
  return lines.join('\n')
}

export function downloadText(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function reportFilename(base: string, extension: string, locale: string): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `${base}-${locale}-${stamp}.${extension}`
}

export function buildReportWithI18n(input: ReportInput, i18n: I18nValue) {
  return createReport(input, i18n)
}

