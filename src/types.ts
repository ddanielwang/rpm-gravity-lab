export type Locale = 'zh' | 'en'
export type AxisMode = 'single' | 'dual'
export type Direction = 'cw' | 'ccw'
export type SingleInputMode = 'angle' | 'duration'
export type DualSpeedMode = 'ratio' | 'independent'
export type AngularUnit = 'deg' | 'rpm' | 'rad'
export type ViewPreset = 'oblique' | 'front' | 'side' | 'north' | 'south'
export type StageMode = 'compare' | 'single' | 'dual'
export type SphereBackground = 'white' | 'transparent'
export type SphereFill = 'white' | 'transparent'
export type SpeedOption = number

export interface GlobalConfig {
  duration: number
  dt: number
  eccentricityMm: number
  neighborhoodDeg: number
  unit: AngularUnit
}

export interface SingleConfig {
  direction: Direction
  inputMode: SingleInputMode
  turns: number
  activeDuration: number
  omega: number // canonical rad/s
}

export interface DualConfig {
  speedMode: DualSpeedMode
  omega1: number // outer X, canonical rad/s
  ratio: number // omega2 / omega1 (inner / outer)
  ratioX?: number // display ratio outer component x in x:y
  ratioY?: number // display ratio inner component y in x:y
  omega2: number // inner Y, canonical rad/s (independent mode)
}

export interface LayerState {
  heat: boolean
  path: boolean
  vector: boolean
}

export interface LiveStats {
  coverage: number
  maxDwell: number
  peakMean: number
}

export interface BuildReport {
  single: number
  dual: number
  total: number
}

export interface ExperimentConfigs {
  global: GlobalConfig
  single: SingleConfig
  dual: DualConfig
}

export interface PresetDefinition {
  id: string
  target: AxisMode | 'both'
  labelKey: string
  detailKey: string
  config: Partial<GlobalConfig> & {
    single?: Partial<SingleConfig>
    dual?: Partial<DualConfig>
  }
}

export type WarningSeverity = 'critical' | 'warning' | 'info' | 'good'

export interface PhysicsWarning {
  code: string
  severity: WarningSeverity
  params: Record<string, string | number>
}
