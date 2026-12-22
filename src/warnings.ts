import { ONE_TURN } from './physics/math'
import { centrifugalForDual, centrifugalForSingle } from './physics/simulation'
import type { SimulationData } from './physics/simulation'
import type { I18nValue } from './i18n'
import type {
  DualConfig,
  GlobalConfig,
  PhysicsWarning,
  SingleConfig,
  WarningSeverity,
} from './types'

const SEVERITY_ORDER: Record<WarningSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
  good: 3,
}

function nearRational(value: number, tolerance = 0.002): { p: number; q: number } | null {
  for (let q = 1; q <= 12; q += 1) {
    const p = Math.round(value * q)
    if (p <= 0) continue
    if (Math.abs(value - p / q) <= tolerance) return { p, q }
  }
  return null
}

export function buildWarnings(
  single: SimulationData,
  dual: SimulationData,
  configs: { global: GlobalConfig; single: SingleConfig; dual: DualConfig },
): PhysicsWarning[] {
  const warnings: PhysicsWarning[] = []
  const { global, single: singleCfg, dual: dualCfg } = configs
  const singleOmegaDeg = (Math.abs(single.meta.omega ?? 0) * 180) / Math.PI
  const dualOmegaMaxDeg =
    (Math.max(
      Math.abs(dual.meta.omega1 ?? 0),
      Math.abs(dual.meta.omega2 ?? 0),
    ) *
      180) /
    Math.PI
  const maxOmegaDeg = Math.max(singleOmegaDeg, dualOmegaMaxDeg)
  const effectiveDt = Math.max(single.dt, dual.dt)
  const stepDeg = maxOmegaDeg * effectiveDt

  if (stepDeg > 5) {
    warnings.push({
      code: 'samplingCritical',
      severity: 'critical',
      params: {
        step: stepDeg,
        suggest: Math.max(0.0005, (2 / maxOmegaDeg) * 0.9),
      },
    })
  } else if (stepDeg > 2) {
    warnings.push({
      code: 'samplingCoarse',
      severity: 'warning',
      params: {
        step: stepDeg,
        suggest: Math.max(0.0005, (2 / maxOmegaDeg) * 0.9),
      },
    })
  } else {
    warnings.push({
      code: 'samplingFine',
      severity: 'good',
      params: { step: stepDeg },
    })
  }

  if (single.meta.capped || dual.meta.capped) {
    warnings.push({
      code: 'sampleCapped',
      severity: 'warning',
      params: {
        count: Math.max(single.sampleCount, dual.sampleCount),
        dt: Math.max(single.dt, dual.dt),
      },
    })
  }

  const singleCentrifuge = centrifugalForSingle(singleCfg, global.eccentricityMm)
  const dualCentrifuge = centrifugalForDual(dualCfg, global.eccentricityMm)
  const maxCentrifuge = Math.max(singleCentrifuge, dualCentrifuge)
  const centrifugalParams = {
    g: maxCentrifuge,
    mg: maxCentrifuge * 1000,
    r: global.eccentricityMm,
  }
  if (maxCentrifuge >= 0.1) {
    warnings.push({ code: 'centrifugeCritical', severity: 'critical', params: centrifugalParams })
  } else if (maxCentrifuge >= 0.03) {
    warnings.push({ code: 'centrifugeWarn', severity: 'warning', params: centrifugalParams })
  } else if (maxCentrifuge >= 0.002) {
    warnings.push({ code: 'centrifugeInfo', severity: 'info', params: centrifugalParams })
  }

  const singleResidual = single.finalResidual
  if (singleResidual >= 0.15) {
    warnings.push({
      code: 'singleResidualCritical',
      severity: 'critical',
      params: { residual: singleResidual },
    })
  } else if (singleResidual >= 0.03) {
    warnings.push({
      code: 'singleResidualWarn',
      severity: 'warning',
      params: { residual: singleResidual },
    })
  }

  if ((single.meta.targetAngleRad ?? 0) < ONE_TURN - 1e-6) {
    warnings.push({
      code: 'singlePartial',
      severity: 'warning',
      params: {
        angle: ((single.meta.targetAngleRad ?? 0) * 180) / Math.PI,
      },
    })
  }

  if ((single.meta.holdDuration ?? 0) > 0.5) {
    warnings.push({
      code: 'singleHold',
      severity: 'info',
      params: {
        active: single.meta.actualActiveDuration ?? 0,
        hold: single.meta.holdDuration ?? 0,
      },
    })
  }

  const effectiveRatio =
    dualCfg.speedMode === 'ratio'
      ? dualCfg.ratio
      : dualCfg.omega2 / Math.max(dualCfg.omega1, 1e-9)
  const effectiveInnerOmega =
    dualCfg.speedMode === 'ratio' ? dualCfg.omega1 * effectiveRatio : dualCfg.omega2
  if (Math.abs(effectiveInnerOmega) < 1e-9) {
    // In the Workbench/Wadhwa frame, a stationary inner axis still leaves a
    // valid horizontal single-axis rotation about the outer X shaft.
    warnings.push({
      code: 'innerStationary',
      severity: 'info',
      params: {},
    })
  } else {
    const rational = nearRational(Math.abs(effectiveRatio))
    if (rational) {
      warnings.push({
        code: 'resonance',
        severity: 'warning',
        params: { ratio: effectiveRatio },
      })
    } else {
      warnings.push({
        code: 'quasiPeriodic',
        severity: 'info',
        params: { ratio: effectiveRatio },
      })
    }
  }

  if (dual.finalStats.coverage < 25) {
    warnings.push({
      code: 'dualCoverageLow',
      severity: 'critical',
      params: { coverage: dual.finalStats.coverage },
    })
  } else if (dual.finalStats.coverage >= 60) {
    warnings.push({
      code: 'dualCoverageGood',
      severity: 'good',
      params: { coverage: dual.finalStats.coverage },
    })
  }

  if (maxOmegaDeg > 180) {
    warnings.push({
      code: 'speedHigh',
      severity: 'info',
      params: { omega: maxOmegaDeg },
    })
  }

  if (global.duration >= 600) {
    warnings.push({
      code: 'durationLong',
      severity: 'info',
      params: { duration: global.duration },
    })
  }

  warnings.push({
    code: 'poleAccumulation',
    severity: 'info',
    params: {},
  })
  warnings.push({
    code: 'deterministic',
    severity: 'good',
    params: {},
  })

  return warnings.sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
  )
}

function formatNumber(value: number, digits = 2): number {
  return Number(value.toFixed(digits))
}

export function localizeWarning(
  warning: PhysicsWarning,
  t: I18nValue['t'],
  num: I18nValue['num'],
): { title: string; detail: string; severity: WarningSeverity } {
  const code = warning.code
  let params: Record<string, string | number> = warning.params
  if (code.startsWith('sampling')) {
    params = { step: num(warning.params.step as number, 2), suggest: num(warning.params.suggest as number, 3) }
  } else if (code === 'sampleCapped') {
    params = { count: num(warning.params.count as number, 0), dt: num(warning.params.dt as number, 4) }
  } else if (code.startsWith('centrifuge')) {
    params = {
      r: num(warning.params.r as number, 0),
      mg: num(warning.params.mg as number, 1),
      g: num(warning.params.g as number, 4),
    }
  } else if (code === 'singleResidualWarn' || code === 'singleResidualCritical') {
    params = { residual: num(warning.params.residual as number, 3) }
  } else if (code === 'singlePartial') {
    params = { angle: num(warning.params.angle as number, 1) }
  } else if (code === 'singleHold') {
    params = {
      active: num(warning.params.active as number, 1),
      hold: num(warning.params.hold as number, 1),
    }
  } else if (code === 'resonance' || code === 'quasiPeriodic') {
    params = { ratio: num(warning.params.ratio as number, 4) }
  } else if (code === 'dualCoverageLow' || code === 'dualCoverageGood') {
    params = { coverage: num(warning.params.coverage as number, 1) }
  } else if (code === 'speedHigh') {
    params = { omega: num(warning.params.omega as number, 1) }
  } else if (code === 'durationLong') {
    params = { duration: num(warning.params.duration as number, 0) }
  }
  return {
    title: t(`warnings.${code}.title`, params),
    detail: t(`warnings.${code}.detail`, params),
    severity: warning.severity,
  }
}

export type VerdictCode = 'good' | 'limited' | 'weak'

export function getVerdict(coverage: number, residual: number): VerdictCode {
  if (coverage >= 60 && residual <= 0.2) return 'good'
  if (coverage >= 28 || residual <= 0.5) return 'limited'
  return 'weak'
}

export { formatNumber }
