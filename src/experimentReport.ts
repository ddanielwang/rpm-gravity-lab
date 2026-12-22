import type { I18nValue } from './i18n'
import { DEG } from './physics/math'
import {
  buildDualSimulation,
  buildSingleSimulation,
  centrifugalForDual,
  centrifugalForSingle,
  type SimulationData,
} from './physics/simulation'
import { DEFAULT_GLOBAL, PRESETS } from './presets'
import type { ExperimentReportExtension, ExperimentStrategyJson } from './report'
import type { DualConfig, GlobalConfig, SingleConfig } from './types'

export type ExperimentSource = 'current' | 'preset' | 'literature'
export type StrategyClass = 'micro' | 'hypo' | 'risk'

export const SMG_MICRO_G = 0.01
export const SMG_HYPO_G = 0.4
export const CENTRIFUGE_RISK_G = 0.03

const LITERATURE_BASE: GlobalConfig = {
  ...DEFAULT_GLOBAL,
  duration: 600,
  dt: 0.02,
  neighborhoodDeg: 10,
  eccentricityMm: 0,
}

export interface ExperimentStrategy {
  id: string
  source: ExperimentSource
  presetId: string | null
  mode: 'single' | 'dual'
  nameKey: string
  isCurrent: boolean
  global: GlobalConfig
  single?: SingleConfig
  dual?: DualConfig
  omegaOuterRad: number
  omegaInnerRad: number
  gamma: number | null
  targetAngleDeg: number | null
  duration: number
  dt: number
  neighborhoodDeg: number
  eccentricityMm: number
  taSMG: number
  coverage: number
  peakMean: number
  maxDwell: number
  centrifugeG: number
  centrifugeMg: number
  classification: StrategyClass
  sampleCount: number
  capped: boolean
}

export interface ExperimentHighlights {
  lowest?: ExperimentStrategy
  balanced?: ExperimentStrategy
  riskCount: number
  centrifugeRiskCount: number
  currentDual?: ExperimentStrategy
}

export interface ExperimentReportData {
  generatedAt: string
  strategies: ExperimentStrategy[]
  highlights: ExperimentHighlights
}

export interface BuildExperimentReportInput {
  global: GlobalConfig
  singleConfig: SingleConfig
  dualConfig: DualConfig
  currentSingle: SimulationData
  currentDual: SimulationData
}

interface SimulationSummary {
  taSMG: number
  coverage: number
  peakMean: number
  maxDwell: number
  duration: number
  dt: number
  neighborhoodDeg: number
  sampleCount: number
  capped: boolean
  omegaOuterRad: number
  omegaInnerRad: number
  gamma: number | null
  targetAngleDeg: number | null
}

interface StrategyInput {
  id: string
  source: ExperimentSource
  presetId: string | null
  mode: 'single' | 'dual'
  nameKey: string
  isCurrent: boolean
  global: GlobalConfig
  single?: SingleConfig
  dual?: DualConfig
  eccentricityMm: number
  summary: SimulationSummary
}

function classifySmg(taSMG: number, centrifugeG: number): StrategyClass {
  if (taSMG >= SMG_HYPO_G || centrifugeG >= CENTRIFUGE_RISK_G) return 'risk'
  if (taSMG < SMG_MICRO_G) return 'micro'
  return 'hypo'
}

export function summarizeSimulation(sim: SimulationData): SimulationSummary {
  const single = sim.mode === 'single'
  return {
    taSMG: sim.finalResidual,
    coverage: sim.finalStats.coverage,
    peakMean: sim.finalStats.peakMean,
    maxDwell: sim.finalStats.maxDwell,
    duration: sim.duration,
    dt: sim.dt,
    neighborhoodDeg: sim.meta.neighborhoodDeg,
    sampleCount: sim.sampleCount,
    capped: sim.meta.capped,
    omegaOuterRad: single ? 0 : sim.meta.omega1 ?? 0,
    omegaInnerRad: single ? sim.meta.omega ?? 0 : sim.meta.omega2 ?? 0,
    gamma: single ? null : sim.meta.ratio ?? null,
    targetAngleDeg: single
      ? ((sim.meta.targetAngleRad ?? 0) * 180) / Math.PI
      : null,
  }
}

function dynamicsKey(
  mode: 'single' | 'dual',
  global: GlobalConfig,
  single?: SingleConfig,
  dual?: DualConfig,
): string {
  const common = `${mode}|${global.duration}|${global.dt}|${global.neighborhoodDeg}`
  if (mode === 'single' && single) {
    return `${common}|${single.direction}|${single.inputMode}|${single.turns}|${single.activeDuration}|${single.omega}`
  }
  if (mode === 'dual' && dual) {
    return `${common}|${dual.speedMode}|${dual.omega1}|${dual.ratio}|${dual.omega2}`
  }
  return `${common}|missing`
}

function buildSummary(
  mode: 'single' | 'dual',
  global: GlobalConfig,
  single?: SingleConfig,
  dual?: DualConfig,
): SimulationSummary {
  const common = {
    duration: global.duration,
    dt: global.dt,
    neighborhoodDeg: global.neighborhoodDeg,
  }
  const sim =
    mode === 'single'
      ? buildSingleSimulation({ ...common, single })
      : buildDualSimulation({ ...common, dual })
  return summarizeSimulation(sim)
}

function rowFromSummary(input: StrategyInput): ExperimentStrategy {
  const centrifugeG =
    input.mode === 'single'
      ? centrifugalForSingle(input.single!, input.eccentricityMm)
      : centrifugalForDual(input.dual!, input.eccentricityMm)
  return {
    id: input.id,
    source: input.source,
    presetId: input.presetId,
    mode: input.mode,
    nameKey: input.nameKey,
    isCurrent: input.isCurrent,
    global: input.global,
    single: input.single,
    dual: input.dual,
    omegaOuterRad: input.summary.omegaOuterRad,
    omegaInnerRad: input.summary.omegaInnerRad,
    gamma: input.summary.gamma,
    targetAngleDeg: input.summary.targetAngleDeg,
    duration: input.summary.duration,
    dt: input.summary.dt,
    neighborhoodDeg: input.summary.neighborhoodDeg,
    eccentricityMm: input.eccentricityMm,
    taSMG: input.summary.taSMG,
    coverage: input.summary.coverage,
    peakMean: input.summary.peakMean,
    maxDwell: input.summary.maxDwell,
    centrifugeG,
    centrifugeMg: centrifugeG * 1000,
    classification: classifySmg(input.summary.taSMG, centrifugeG),
    sampleCount: input.summary.sampleCount,
    capped: input.summary.capped,
  }
}

function mergeGlobal(base: GlobalConfig, preset: (typeof PRESETS)[number]['config']): GlobalConfig {
  return {
    ...base,
    duration: preset.duration ?? base.duration,
    dt: preset.dt ?? base.dt,
    eccentricityMm: preset.eccentricityMm ?? base.eccentricityMm,
    neighborhoodDeg: preset.neighborhoodDeg ?? base.neighborhoodDeg,
  }
}

function computeHighlights(strategies: ExperimentStrategy[]): ExperimentHighlights {
  const byResidual = [...strategies].sort((a, b) => a.taSMG - b.taSMG)
  const broad = strategies.filter((strategy) => strategy.coverage >= 60)
  const balanced =
    broad.length > 0
      ? [...broad].sort((a, b) => a.taSMG - b.taSMG)[0]
      : [...strategies].sort((a, b) => b.coverage - a.coverage)[0]
  return {
    lowest: byResidual[0],
    balanced,
    riskCount: strategies.filter((strategy) => strategy.classification === 'risk').length,
    centrifugeRiskCount: strategies.filter(
      (strategy) => strategy.centrifugeG >= CENTRIFUGE_RISK_G,
    ).length,
    currentDual: strategies.find(
      (strategy) => strategy.isCurrent && strategy.mode === 'dual',
    ),
  }
}

export function buildExperimentReport(input: BuildExperimentReportInput): ExperimentReportData {
  const currentGlobal = input.global
  const cache = new Map<string, SimulationSummary>()
  const currentSingleKey = dynamicsKey(
    'single',
    currentGlobal,
    input.singleConfig,
    input.dualConfig,
  )
  const currentDualKey = dynamicsKey(
    'dual',
    currentGlobal,
    input.singleConfig,
    input.dualConfig,
  )
  cache.set(currentSingleKey, summarizeSimulation(input.currentSingle))
  cache.set(currentDualKey, summarizeSimulation(input.currentDual))

  const getSummary = (
    mode: 'single' | 'dual',
    global: GlobalConfig,
    single?: SingleConfig,
    dual?: DualConfig,
  ): SimulationSummary => {
    const key = dynamicsKey(mode, global, single, dual)
    const cached = cache.get(key)
    if (cached) return cached
    const summary = buildSummary(mode, global, single, dual)
    cache.set(key, summary)
    return summary
  }

  const currentRows: ExperimentStrategy[] = [
    rowFromSummary({
      id: 'current-single',
      source: 'current',
      presetId: null,
      mode: 'single',
      nameKey: 'experiment.currentSingle',
      isCurrent: true,
      global: currentGlobal,
      single: input.singleConfig,
      eccentricityMm: currentGlobal.eccentricityMm,
      summary: summarizeSimulation(input.currentSingle),
    }),
    rowFromSummary({
      id: 'current-dual',
      source: 'current',
      presetId: null,
      mode: 'dual',
      nameKey: 'experiment.currentDual',
      isCurrent: true,
      global: currentGlobal,
      dual: input.dualConfig,
      eccentricityMm: currentGlobal.eccentricityMm,
      summary: summarizeSimulation(input.currentDual),
    }),
  ]

  const presetRows: ExperimentStrategy[] = []
  for (const preset of PRESETS) {
    const global = mergeGlobal(currentGlobal, preset.config)
    const single = preset.config.single
      ? { ...input.singleConfig, ...preset.config.single }
      : input.singleConfig
    const dual = preset.config.dual
      ? { ...input.dualConfig, ...preset.config.dual }
      : input.dualConfig
    if (preset.target === 'single' || preset.target === 'both') {
      presetRows.push(
        rowFromSummary({
          id: `preset-${preset.id}-single`,
          source: 'preset',
          presetId: preset.id,
          mode: 'single',
          nameKey: preset.labelKey,
          isCurrent: false,
          global,
          single,
          eccentricityMm: global.eccentricityMm,
          summary: getSummary('single', global, single),
        }),
      )
    }
    if (preset.target === 'dual' || preset.target === 'both') {
      presetRows.push(
        rowFromSummary({
          id: `preset-${preset.id}-dual`,
          source: 'preset',
          presetId: preset.id,
          mode: 'dual',
          nameKey: preset.labelKey,
          isCurrent: false,
          global,
          dual,
          eccentricityMm: global.eccentricityMm,
          summary: getSummary('dual', global, undefined, dual),
        }),
      )
    }
  }

  const literatureRows: ExperimentStrategy[] = []
  const appendLiteratureVariants = (
    key: string,
    label0: string,
    label35: string,
    omega1: number,
    ratio: number,
  ) => {
    const dual: DualConfig = {
      speedMode: 'ratio',
      omega1,
      ratio,
      omega2: 0,
    }
    for (const variant of [
      { r: 0, labelKey: label0 },
      { r: 35, labelKey: label35 },
    ]) {
      const global = { ...LITERATURE_BASE, eccentricityMm: variant.r }
      literatureRows.push(
        rowFromSummary({
          id: `lit-${key}-${variant.r}`,
          source: 'literature',
          presetId: null,
          mode: 'dual',
          nameKey: variant.labelKey,
          isCurrent: false,
          global,
          dual,
          eccentricityMm: variant.r,
          summary: getSummary('dual', global, undefined, dual),
        }),
      )
    }
  }

  appendLiteratureVariants(
    'slow',
    'experiment.litSlow0',
    'experiment.litSlow35',
    30 * DEG,
    Math.SQRT2,
  )
  appendLiteratureVariants(
    'medium',
    'experiment.litMedium0',
    'experiment.litMedium35',
    90 * DEG,
    Math.SQRT2,
  )
  appendLiteratureVariants(
    'one-one',
    'experiment.litOneOne0',
    'experiment.litOneOne35',
    60 * DEG,
    -1,
  )

  // The r variants share dynamics; avoid building the same simulation three times.
  const strategies = [...currentRows, ...presetRows, ...literatureRows]
  return {
    generatedAt: new Date().toISOString(),
    strategies,
    highlights: computeHighlights(strategies),
  }
}

export function strategyName(strategy: ExperimentStrategy, t: I18nValue['t']): string {
  return t(strategy.nameKey)
}

export function strategyModeLabel(
  strategy: ExperimentStrategy,
  t: I18nValue['t'],
): string {
  return strategy.mode === 'single' ? t('common.single') : t('common.dual')
}

export function strategyGroupLabel(
  source: ExperimentSource,
  t: I18nValue['t'],
): string {
  if (source === 'current') return t('experiment.groupCurrent')
  if (source === 'preset') return t('experiment.groupPresets')
  return t('experiment.groupLiterature')
}

export function classificationLabel(
  strategy: ExperimentStrategy,
  t: I18nValue['t'],
): string {
  if (strategy.classification === 'micro') return t('experiment.classMicro')
  if (strategy.classification === 'hypo') return t('experiment.classHypo')
  return t('experiment.classRisk')
}

export function classificationNote(
  classification: StrategyClass,
  t: I18nValue['t'],
): string {
  if (classification === 'micro') return t('experiment.classMicroNote')
  if (classification === 'hypo') return t('experiment.classHypoNote')
  return t('experiment.classRiskNote')
}

export function formatSmgParts(value: number, i18n: I18nValue) {
  const verySmall = value > 0 && value < 1e-6
  const digits = value > 0 && value < 0.01 ? 8 : 4
  const scientific = value === 0 ? '0' : value.toExponential(2)
  const mg = value * 1000
  const mgText = i18n.num(mg, mg >= 1 ? 2 : 4)
  const main = verySmall
    ? `${scientific} g`
    : `${i18n.num(value, digits)} g`
  const sub =
    value === 0
      ? '0 mg'
      : verySmall
        ? `${scientific} g · ${mg.toExponential(2)} mg`
        : value < 0.01
          ? `${scientific} g · ${mgText} mg`
          : `${mgText} mg`
  return {
    main,
    sub,
    scientific,
    mg: verySmall ? mg.toExponential(2) : mgText,
  }
}

export function formatOmegaParts(rad: number, i18n: I18nValue) {
  return {
    deg: `${i18n.num((rad * 180) / Math.PI, 2)} °/s`,
    rad: `${i18n.num(rad, 4)} rad/s`,
  }
}

export function formatRatio(strategy: ExperimentStrategy, i18n: I18nValue): string {
  if (strategy.mode === 'single') {
    return strategy.targetAngleDeg === null
      ? '—'
      : `θ = ${i18n.num(strategy.targetAngleDeg, 1)}°`
  }
  return strategy.gamma === null ? '—' : `γ = ${i18n.num(strategy.gamma, 4)}`
}

export function formatOffset(mm: number, i18n: I18nValue): { main: string; sub: string } {
  return {
    main: `${i18n.num(mm, 1)} mm`,
    sub: `${i18n.num(mm / 10, 2)} cm`,
  }
}

export function formatCentrifugeParts(valueG: number, i18n: I18nValue) {
  const mg = valueG * 1000
  return {
    main: `${i18n.num(mg, mg >= 1 ? 2 : 4)} mg`,
    sub: `${i18n.num(valueG, valueG < 0.001 ? 7 : 5)} g`,
  }
}

export function formatDurationParts(
  duration: number,
  dt: number,
  i18n: I18nValue,
) {
  return {
    main: `${i18n.num(duration, 0)} s`,
    sub: `Δt ${i18n.num(dt, 3)} s`,
  }
}

export function buildRecommendations(
  data: ExperimentReportData,
  i18n: I18nValue,
): string[] {
  const { t } = i18n
  const { lowest, balanced, riskCount, currentDual } = data.highlights
  const recommendations: string[] = []
  if (lowest) {
    recommendations.push(
      t('experiment.recLowest', {
        name: strategyName(lowest, t),
        mode: strategyModeLabel(lowest, t),
        smg: i18n.num(lowest.taSMG, 8),
        coverage: i18n.num(lowest.coverage, 1),
      }),
    )
  }
  const balancedBroad = data.strategies.filter((strategy) => strategy.coverage >= 60)
  if (balanced && balancedBroad.length > 0) {
    recommendations.push(
      t('experiment.recBalanced', {
        name: strategyName(balanced, t),
        mode: strategyModeLabel(balanced, t),
        smg: i18n.num(balanced.taSMG, 8),
        coverage: i18n.num(balanced.coverage, 1),
      }),
    )
  } else {
    recommendations.push(t('experiment.recNoBalanced'))
  }
  if (currentDual) {
    recommendations.push(
      t('experiment.recCurrent', {
        smg: i18n.num(currentDual.taSMG, 8),
        coverage: i18n.num(currentDual.coverage, 1),
        mg: i18n.num(currentDual.centrifugeMg, 2),
      }),
    )
  }
  recommendations.push(t('experiment.recSingleCaution'))
  if (riskCount > 0) {
    recommendations.push(t('experiment.recRisk', { count: riskCount }))
  }
  return recommendations
}

export function buildExperimentReportExtension(
  data: ExperimentReportData,
  i18n: I18nValue,
): ExperimentReportExtension {
  const { t } = i18n
  const strategies: ExperimentStrategyJson[] = data.strategies.map((strategy) => ({
    strategy_id: strategy.id,
    source: strategy.source,
    preset_id: strategy.presetId,
    mode: strategy.mode,
    name: strategyName(strategy, t),
    is_current: strategy.isCurrent,
    omega_outer_deg_s: (strategy.omegaOuterRad * 180) / Math.PI,
    omega_outer_rad_s: strategy.omegaOuterRad,
    omega_inner_deg_s: (strategy.omegaInnerRad * 180) / Math.PI,
    omega_inner_rad_s: strategy.omegaInnerRad,
    ratio_gamma: strategy.gamma,
    single_target_angle_deg: strategy.targetAngleDeg,
    duration_s: strategy.duration,
    dt_s: strategy.dt,
    eccentricity_mm: strategy.eccentricityMm,
    eccentricity_cm: strategy.eccentricityMm / 10,
    neighborhood_deg: strategy.neighborhoodDeg,
    taSMG_g: strategy.taSMG,
    taSMG_mg: strategy.taSMG * 1000,
    taSMG_scientific: strategy.taSMG === 0 ? '0' : strategy.taSMG.toExponential(2),
    coverage_pct: strategy.coverage,
    peak_mean: strategy.peakMean,
    max_dwell_s: strategy.maxDwell,
    centrifuge_g: strategy.centrifugeG,
    centrifuge_mg: strategy.centrifugeMg,
    classification_code: strategy.classification,
    classification_label: classificationLabel(strategy, t),
    sample_count: strategy.sampleCount,
    sample_cap_engaged: strategy.capped,
  }))

  return {
    schema: 'rpm-gravity-preflight-experiment-report/1.0',
    generatedAt: data.generatedAt,
    assumptions: [
      t('experiment.assumptionRigid'),
      t('experiment.assumptionNoHardware'),
      t('experiment.assumptionNoBio'),
      t('experiment.assumptionSmg'),
      t('experiment.assumptionCoverage'),
      t('experiment.assumptionOffset'),
    ],
    reference: t('experiment.reference'),
    baseline_note: t('experiment.baselineNote'),
    literature_note: t('experiment.literatureNote'),
    single_axis_note: t('experiment.singleAxisYNote'),
    class_note: t('experiment.classNote'),
    footer: t('experiment.footer'),
    classification_legend: (['micro', 'hypo', 'risk'] as StrategyClass[]).map((code) => ({
      code,
      label:
        code === 'micro'
          ? t('experiment.classMicro')
          : code === 'hypo'
            ? t('experiment.classHypo')
            : t('experiment.classRisk'),
      note: classificationNote(code, t),
    })),
    strategies,
    recommendations: buildRecommendations(data, i18n),
  }
}

function mdEscape(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

export function buildExperimentReportMarkdown(
  data: ExperimentReportData,
  i18n: I18nValue,
): string {
  const { t, num, dateTime } = i18n
  const lines: string[] = []
  lines.push(`# ${t('experiment.title')}`)
  lines.push('')
  lines.push(`${t('report.generated')}: ${dateTime(new Date(data.generatedAt))}`)
  lines.push(`${t('report.locale')}: ${i18n.localeTag}`)
  lines.push(`${t('experiment.strategyCount', { count: num(data.strategies.length, 0) })}`)
  lines.push('')
  lines.push(`## ${t('experiment.assumptionsTitle')}`)
  for (const item of [
    t('experiment.assumptionRigid'),
    t('experiment.assumptionNoHardware'),
    t('experiment.assumptionNoBio'),
    t('experiment.assumptionSmg'),
    t('experiment.assumptionCoverage'),
    t('experiment.assumptionOffset'),
  ]) {
    lines.push(`- ${item}`)
  }
  lines.push('')
  lines.push(`**${t('experiment.referenceShort')}** ${t('experiment.reference')}`)
  lines.push('')
  lines.push(t('experiment.baselineNote'))
  lines.push('')
  lines.push(t('experiment.literatureNote'))
  lines.push('')
  lines.push(`## ${t('experiment.matrixTitle')}`)
  lines.push(
    `| ${t('experiment.tableGroup')} | ${t('experiment.tableStrategy')} | ${t('experiment.tableMode')} | ${t('experiment.tableOuter')} | ${t('experiment.tableInner')} | ${t('experiment.tableRatio')} | ${t('experiment.tableDuration')} | ${t('experiment.tableOffset')} | ${t('experiment.tableSmg')} | ${t('experiment.tableCoverage')} | ${t('experiment.tablePeakMean')} | ${t('experiment.tableCentrifuge')} | ${t('experiment.tableClass')} |`,
  )
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const strategy of data.strategies) {
    const name = mdEscape(strategyName(strategy, t))
    const group = strategyGroupLabel(strategy.source, t)
    const mode = strategyModeLabel(strategy, t)
    const outer = strategy.mode === 'single' ? '—' : formatOmegaParts(strategy.omegaOuterRad, i18n).deg + ' / ' + formatOmegaParts(strategy.omegaOuterRad, i18n).rad
    const inner = strategy.mode === 'single'
      ? `ω_Y ${formatOmegaParts(strategy.omegaInnerRad, i18n).deg} / ${formatOmegaParts(strategy.omegaInnerRad, i18n).rad}`
      : `${formatOmegaParts(strategy.omegaInnerRad, i18n).deg} / ${formatOmegaParts(strategy.omegaInnerRad, i18n).rad}`
    const ratio = formatRatio(strategy, i18n)
    const duration = `${formatDurationParts(strategy.duration, strategy.dt, i18n).main} (${formatDurationParts(strategy.duration, strategy.dt, i18n).sub})`
    const offset = `${formatOffset(strategy.eccentricityMm, i18n).main} (${formatOffset(strategy.eccentricityMm, i18n).sub})`
    const smg = `${formatSmgParts(strategy.taSMG, i18n).main} (${formatSmgParts(strategy.taSMG, i18n).sub})`
    const coverage = `${num(strategy.coverage, 1)}%`
    const peakMean = `${num(strategy.peakMean, 2)}×`
    const central = `${formatCentrifugeParts(strategy.centrifugeG, i18n).main} / ${formatCentrifugeParts(strategy.centrifugeG, i18n).sub}`
    const className = classificationLabel(strategy, t)
    lines.push(
      `| ${mdEscape(group)} | ${strategy.isCurrent ? `**${name}**` : name} | ${mode} | ${outer} | ${inner} | ${ratio} | ${duration} | ${offset} | ${smg} | ${coverage} | ${peakMean} | ${central} | ${className} |`,
    )
  }
  lines.push('')
  lines.push(`## ${t('experiment.classLegendTitle')}`)
  lines.push(`- **${t('experiment.classMicro')}**: ${t('experiment.classMicroNote')}`)
  lines.push(`- **${t('experiment.classHypo')}**: ${t('experiment.classHypoNote')}`)
  lines.push(`- **${t('experiment.classRisk')}**: ${t('experiment.classRiskNote')}`)
  lines.push('')
  lines.push(t('experiment.classNote'))
  lines.push('')
  lines.push(t('experiment.singleAxisYNote'))
  lines.push('')
  lines.push(`## ${t('experiment.recommendTitle')}`)
  for (const item of buildRecommendations(data, i18n)) {
    lines.push(`- ${item}`)
  }
  lines.push('')
  lines.push(t('experiment.footer'))
  lines.push('')
  lines.push(`${t('report.footer')} ${t('experiment.mdExportNote')}`)
  return lines.join('\n')
}

function csvEscape(value: string | number | boolean | null): string {
  const text = value === null ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

function csvNumber(value: number): string {
  if (!Number.isFinite(value)) return ''
  if (value === 0) return '0'
  if (Math.abs(value) < 1e-4) return value.toExponential(8)
  return String(Number(value.toPrecision(12)))
}

export function buildExperimentReportCsv(
  data: ExperimentReportData,
  i18n: I18nValue,
): string {
  const headers = [
    'strategy_id',
    'source',
    'preset_id',
    'mode',
    'strategy_name',
    'is_current',
    'omega_outer_deg_s',
    'omega_outer_rad_s',
    'omega_inner_deg_s',
    'omega_inner_rad_s',
    'ratio_gamma',
    'single_target_angle_deg',
    'duration_s',
    'dt_s',
    'eccentricity_mm',
    'eccentricity_cm',
    'neighborhood_deg',
    'taSMG_g',
    'taSMG_mg',
    'taSMG_scientific',
    'coverage_pct',
    'peak_mean',
    'max_dwell_s',
    'centrifuge_g',
    'centrifuge_mg',
    'classification_code',
    'classification_label',
    'sample_count',
    'sample_cap_engaged',
  ]
  const rows = data.strategies.map((strategy) => [
    strategy.id,
    strategy.source,
    strategy.presetId,
    strategy.mode,
    strategyName(strategy, i18n.t),
    strategy.isCurrent,
    csvNumber((strategy.omegaOuterRad * 180) / Math.PI),
    csvNumber(strategy.omegaOuterRad),
    csvNumber((strategy.omegaInnerRad * 180) / Math.PI),
    csvNumber(strategy.omegaInnerRad),
    strategy.gamma === null ? '' : csvNumber(strategy.gamma),
    strategy.targetAngleDeg === null ? '' : csvNumber(strategy.targetAngleDeg),
    csvNumber(strategy.duration),
    csvNumber(strategy.dt),
    csvNumber(strategy.eccentricityMm),
    csvNumber(strategy.eccentricityMm / 10),
    csvNumber(strategy.neighborhoodDeg),
    csvNumber(strategy.taSMG),
    csvNumber(strategy.taSMG * 1000),
    strategy.taSMG === 0 ? '0' : strategy.taSMG.toExponential(8),
    csvNumber(strategy.coverage),
    csvNumber(strategy.peakMean),
    csvNumber(strategy.maxDwell),
    csvNumber(strategy.centrifugeG),
    csvNumber(strategy.centrifugeMg),
    strategy.classification,
    classificationLabel(strategy, i18n.t),
    String(strategy.sampleCount),
    String(strategy.capped),
  ])
  return [headers, ...rows]
    .map((row) => row.map((value) => csvEscape(value)).join(','))
    .join('\n')
}
