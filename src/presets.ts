import { DEG, ONE_TURN } from './physics/math'
import type {
  AngularUnit,
  DualConfig,
  ExperimentConfigs,
  GlobalConfig,
  PresetDefinition,
  SingleConfig,
} from './types'

export const DEFAULT_SINGLE: SingleConfig = {
  direction: 'cw',
  inputMode: 'angle',
  turns: 0.25,
  activeDuration: 60,
  omega: 1.5 * DEG,
}

export const DEFAULT_DUAL: DualConfig = {
  speedMode: 'ratio',
  omega1: 120 * DEG,
  ratio: Math.SQRT2,
  ratioX: 1,
  ratioY: Math.SQRT2,
  omega2: 120 * Math.SQRT2 * DEG,
}

export const DEFAULT_GLOBAL: GlobalConfig = {
  duration: 60,
  dt: 0.01,
  eccentricityMm: 20,
  neighborhoodDeg: 10,
  unit: 'deg',
}

export const INITIAL_CONFIG: ExperimentConfigs = {
  global: DEFAULT_GLOBAL,
  single: DEFAULT_SINGLE,
  dual: DEFAULT_DUAL,
}

export const PRESETS: PresetDefinition[] = [
  {
    id: 'single-quarter',
    target: 'single',
    labelKey: 'control.presetSingleQuarter',
    detailKey: 'control.presetSingleQuarterDetail',
    config: {
      duration: 60,
      dt: 0.01,
      single: {
        direction: 'cw',
        inputMode: 'angle',
        turns: 0.25,
        omega: 1.5 * DEG,
      },
    },
  },
  {
    id: 'single-three-quarter',
    target: 'single',
    labelKey: 'control.presetSingleThreeQuarter',
    detailKey: 'control.presetSingleThreeQuarterDetail',
    config: {
      duration: 60,
      dt: 0.01,
      single: {
        direction: 'cw',
        inputMode: 'angle',
        turns: 0.75,
        omega: 4.5 * DEG,
      },
    },
  },
  {
    id: 'single-full',
    target: 'single',
    labelKey: 'control.presetSingleFull',
    detailKey: 'control.presetSingleFullDetail',
    config: {
      duration: 60,
      dt: 0.01,
      single: {
        direction: 'cw',
        inputMode: 'angle',
        turns: 1,
        omega: 6 * DEG,
      },
    },
  },
  {
    id: 'dual-one-one',
    target: 'dual',
    labelKey: 'control.presetDualOneOne',
    detailKey: 'control.presetDualOneOneDetail',
    config: {
      duration: 60,
      dt: 0.01,
      dual: {
        speedMode: 'ratio',
        omega1: 60 * DEG,
        ratio: -1,
      },
    },
  },
  {
    id: 'dual-sqrt2',
    target: 'dual',
    labelKey: 'control.presetDualSqrt2',
    detailKey: 'control.presetDualSqrt2Detail',
    config: {
      duration: 60,
      dt: 0.01,
      dual: {
        speedMode: 'ratio',
        omega1: 120 * DEG,
        ratio: Math.SQRT2,
      },
    },
  },
  {
    id: 'dual-long',
    target: 'both',
    labelKey: 'control.presetLong',
    detailKey: 'control.presetLongDetail',
    config: {
      duration: 1800,
      dt: 0.02,
      single: {
        inputMode: 'duration',
        activeDuration: 1800,
        omega: 30 * DEG,
        direction: 'cw',
      },
      dual: {
        speedMode: 'ratio',
        omega1: 30 * DEG,
        ratio: Math.SQRT2,
      },
    },
  },
  {
    id: 'dual-high-speed',
    target: 'both',
    labelKey: 'control.presetHighSpeed',
    detailKey: 'control.presetHighSpeedDetail',
    config: {
      duration: 120,
      dt: 0.05,
      eccentricityMm: 80,
      single: {
        inputMode: 'duration',
        activeDuration: 120,
        omega: 240 * DEG,
        direction: 'cw',
      },
      dual: {
        speedMode: 'ratio',
        omega1: 240 * DEG,
        ratio: 1.5,
      },
    },
  },
]

export const UNIT_FACTORS: Record<AngularUnit, number> = {
  deg: 180 / Math.PI,
  rpm: 60 / (Math.PI * 2),
  rad: 1,
}

export function fromRadPerSec(rad: number, unit: AngularUnit): number {
  return rad * UNIT_FACTORS[unit]
}

export function toRadPerSec(value: number, unit: AngularUnit): number {
  return value / UNIT_FACTORS[unit]
}

export function unitLabel(unit: AngularUnit): string {
  if (unit === 'deg') return '°/s'
  if (unit === 'rpm') return 'rpm'
  return 'rad/s'
}

export function turnsToDegrees(turns: number): number {
  return turns * 360
}

export function radiansToDegrees(rad: number): number {
  return (rad * 180) / Math.PI
}

export function cyclesFromDuration(omegaRad: number, seconds: number): number {
  return (omegaRad * seconds) / ONE_TURN
}
