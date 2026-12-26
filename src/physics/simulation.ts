import {
  applyMat,
  clamp,
  DEG,
  G0,
  ONE_TURN,
  rotY,
} from './math'
import type {
  AxisMode,
  DualConfig,
  SingleConfig,
} from '../types'

export const HEAT_W = 360
export const HEAT_H = 180
export const MAX_SAMPLES = 320_000
const SNAPSHOT_TARGET = 48

export interface SimulationMeta {
  mode: AxisMode
  duration: number
  requestedDt: number
  dt: number
  sampleCount: number
  capped: boolean
  neighborhoodDeg: number
  heatW: number
  heatH: number
  // single-axis
  omega?: number
  direction?: SingleConfig['direction']
  inputMode?: SingleConfig['inputMode']
  targetAngleRad?: number
  plannedActiveDuration?: number
  actualActiveDuration?: number
  holdDuration?: number
  finalAngleRad?: number
  finalTurns?: number
  // dual-axis
  omega1?: number
  omega2?: number
  ratio?: number
  speedMode?: DualConfig['speedMode']
  outerTurns?: number
  innerTurns?: number
}

export interface DwellStats {
  coverage: number
  maxDwell: number
  peakMean: number
}

export interface SimulationData {
  mode: AxisMode
  duration: number
  dt: number
  sampleCount: number
  positions: Float32Array
  prefix: Float64Array
  heatFinal: Float32Array
  heatSnapshots: Float32Array[]
  snapshotIndices: number[]
  finalStats: DwellStats
  finalResidual: number
  meta: SimulationMeta
  kernel: HeatKernel
}

/**
 * Spherical cone kernel. Each sample adds dt scaled by a smooth angular weight,
 * so cells accumulate a dwell-weight in seconds rather than normalized probability.
 */
export class HeatKernel {
  readonly w: number
  readonly h: number
  readonly radiusRad: number
  private readonly cosR: number
  private readonly oneMinusCos: number
  private readonly rowTheta: Float64Array
  private readonly rowSin: Float64Array
  private readonly rowCos: Float64Array
  private readonly colCos: Float64Array
  private readonly colSin: Float64Array
  private readonly scratchIdx: Int32Array
  private readonly scratchWeight: Float32Array

  constructor(w: number, h: number, radiusDeg: number) {
    this.w = w
    this.h = h
    this.radiusRad = clamp(radiusDeg, 0.5, 45) * DEG
    this.cosR = Math.cos(this.radiusRad)
    this.oneMinusCos = 1 - this.cosR
    this.rowTheta = new Float64Array(h)
    this.rowSin = new Float64Array(h)
    this.rowCos = new Float64Array(h)
    for (let r = 0; r < h; r += 1) {
      const theta = ((r + 0.5) / h) * Math.PI
      this.rowTheta[r] = theta
      this.rowSin[r] = Math.sin(theta)
      this.rowCos[r] = Math.cos(theta)
    }
    this.colCos = new Float64Array(w)
    this.colSin = new Float64Array(w)
    for (let c = 0; c < w; c += 1) {
      const phi = ((c + 0.5) / w) * Math.PI * 2 - Math.PI
      this.colCos[c] = Math.cos(phi)
      this.colSin[c] = Math.sin(phi)
    }
    this.scratchIdx = new Int32Array(w * h)
    this.scratchWeight = new Float32Array(w * h)
  }

  deposit(target: Float32Array, x: number, y: number, z: number, amount: number): void {
    const { w, h, cosR, oneMinusCos, rowSin, rowCos, rowTheta, colCos, colSin } = this
    const theta = Math.acos(clamp(z, -1, 1))
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    const phi = Math.atan2(y, x)
    const cosPhi = Math.cos(phi)
    const sinPhi = Math.sin(phi)
    const row0 = Math.round((theta / Math.PI) * (h - 1))
    const rowSpan = Math.ceil((this.radiusRad / Math.PI) * h) + 2
    const col0 = Math.round(((phi + Math.PI) / (Math.PI * 2)) * w) % w
    const scratchIdx = this.scratchIdx
    const scratchWeight = this.scratchWeight
    let count = 0
    let sum = 0

    for (let dr = -rowSpan; dr <= rowSpan; dr += 1) {
      const row = row0 + dr
      if (row < 0 || row >= h) continue
      const thetaC = rowTheta[row]
      const sinC = rowSin[row]
      const cosC = rowCos[row]
      const denom = sinT * sinC
      const numerator = cosR - cosT * cosC
      let maxDphi: number

      if (denom < 1e-12) {
        if (numerator > 0) continue
        maxDphi = Math.PI
      } else {
        const ratio = numerator / denom
        if (ratio <= -1) maxDphi = Math.PI
        else if (ratio >= 1) continue
        else maxDphi = Math.acos(ratio)
      }

      let colStart = 0
      let colCount = w
      if (maxDphi < Math.PI - 1e-7) {
        const span = Math.ceil((maxDphi / (Math.PI * 2)) * w) + 1
        if (span * 2 + 1 < w) {
          colStart = (col0 - span + w * 2) % w
          colCount = span * 2 + 1
        }
      }
      for (let k = 0; k < colCount; k += 1) {
        const col = (colStart + k) % w
        const cosDphi = colCos[col] * cosPhi + colSin[col] * sinPhi
        const dot = sinT * sinC * cosDphi + cosT * cosC
        if (dot < cosR - 1e-9) continue
        const q = clamp((1 - dot) / oneMinusCos, 0, 1)
        const weight = (1 - q) * (1 - q)
        if (weight <= 0) continue
        scratchIdx[count] = row * w + col
        scratchWeight[count] = weight
        count += 1
        sum += weight
      }
    }

    if (count === 0 || sum <= 0) {
      const row = clamp(row0, 0, h - 1)
      const col = clamp(col0, 0, w - 1)
      target[row * w + col] += amount
      return
    }

    for (let i = 0; i < count; i += 1) {
      target[scratchIdx[i]] += scratchWeight[i] * amount
    }
  }
}

function buildKernel(neighborhoodDeg: number): HeatKernel {
  return new HeatKernel(HEAT_W, HEAT_H, neighborhoodDeg)
}

export function computeDwellStats(heat: Float32Array, w: number, h: number): DwellStats {
  let totalArea = 0
  let coveredArea = 0
  let maxDwell = 0
  let weightedSum = 0
  for (let r = 0; r < h; r += 1) {
    const area = Math.sin(((r + 0.5) / h) * Math.PI)
    totalArea += area * w
    const rowOffset = r * w
    for (let c = 0; c < w; c += 1) {
      const value = heat[rowOffset + c]
      if (value > 0) {
        coveredArea += area
        weightedSum += value * area
        if (value > maxDwell) maxDwell = value
      }
    }
  }
  const meanCovered = coveredArea > 0 ? weightedSum / coveredArea : 0
  return {
    coverage: totalArea > 0 ? (coveredArea / totalArea) * 100 : 0,
    maxDwell,
    peakMean: meanCovered > 0 ? maxDwell / meanCovered : 0,
  }
}

interface BuildInput {
  duration: number
  dt: number
  neighborhoodDeg: number
  single?: SingleConfig
  dual?: DualConfig
}

function prepareSamples(duration: number, requestedDt: number) {
  const raw = Math.floor(duration / Math.max(requestedDt, 1e-5)) + 1
  if (raw <= MAX_SAMPLES) {
    return {
      n: Math.max(2, raw),
      dt: duration / Math.max(1, raw - 1),
      capped: false,
    }
  }
  const n = MAX_SAMPLES
  return { n, dt: duration / (n - 1), capped: true }
}

function recordResidual(
  prefix: Float64Array,
  positions: Float32Array,
  index: number,
): number {
  // Trapezoidal time average over [0, t_index] (Workbench/Wadhwa convention).
  // The prefix stores raw sums; half-weight the two endpoints and divide by the
  // number of intervals. At t=0 the vector is the instantaneous unit gravity.
  if (index <= 0) {
    return Math.sqrt(
      positions[0] ** 2 + positions[1] ** 2 + positions[2] ** 2,
    )
  }
  const base = index * 3
  const sx =
    prefix[base] -
    0.5 * positions[0] -
    0.5 * positions[base]
  const sy =
    prefix[base + 1] -
    0.5 * positions[1] -
    0.5 * positions[base + 1]
  const sz =
    prefix[base + 2] -
    0.5 * positions[2] -
    0.5 * positions[base + 2]
  return Math.sqrt(sx * sx + sy * sy + sz * sz) / index
}


export function residualVectorAtTime(
  sim: SimulationData,
  t: number,
): [number, number, number] {
  const index = indexAtTime(sim, t)
  const base = index * 3
  if (index <= 0) {
    return [sim.positions[base], sim.positions[base + 1], sim.positions[base + 2]]
  }
  const sx =
    (sim.prefix[base] - 0.5 * sim.positions[0] - 0.5 * sim.positions[base]) / index
  const sy =
    (sim.prefix[base + 1] - 0.5 * sim.positions[1] - 0.5 * sim.positions[base + 1]) / index
  const sz =
    (sim.prefix[base + 2] - 0.5 * sim.positions[2] - 0.5 * sim.positions[base + 2]) / index
  return [sx, sy, sz]
}

function finalize(
  mode: AxisMode,
  positions: Float32Array,
  prefix: Float64Array,
  heat: Float32Array,
  snapshots: Float32Array[],
  snapshotIndices: number[],
  kernel: HeatKernel,
  meta: SimulationMeta,
): SimulationData {
  const finalStats = computeDwellStats(heat, kernel.w, kernel.h)
  return {
    mode,
    duration: meta.duration,
    dt: meta.dt,
    sampleCount: meta.sampleCount,
    positions,
    prefix,
    heatFinal: heat,
    heatSnapshots: snapshots,
    snapshotIndices,
    finalStats,
    finalResidual: recordResidual(prefix, positions, meta.sampleCount - 1),
    meta,
    kernel,
  }
}

export function buildSingleSimulation(input: BuildInput): SimulationData {
  const cfg = input.single
  if (!cfg) throw new Error('buildSingleSimulation requires single config')
  const duration = Math.max(0.5, input.duration)
  const { n, dt, capped } = prepareSamples(duration, input.dt)
  const kernel = buildKernel(input.neighborhoodDeg)
  const positions = new Float32Array(n * 3)
  const prefix = new Float64Array(n * 3)
  const heat = new Float32Array(kernel.w * kernel.h)
  const snapshots: Float32Array[] = [new Float32Array(kernel.w * kernel.h)]
  const snapshotIndices: number[] = [-1]
  const stride = Math.max(1, Math.ceil(n / SNAPSHOT_TARGET))
  const omega = Math.max(1e-6, cfg.omega)
  const targetAngle = Math.max(
    0,
    cfg.inputMode === 'angle' ? cfg.turns * ONE_TURN : omega * cfg.activeDuration,
  )
  const plannedActiveDuration = targetAngle / omega
  const actualActiveDuration = Math.min(duration, plannedActiveDuration)
  const sign = cfg.direction === 'cw' ? 1 : -1
  let sx = 0
  let sy = 0
  let sz = 0
  let lastSnapshotIndex = -1

  for (let i = 0; i < n; i += 1) {
    const t = i * dt
    const angle = Math.min(omega * t, targetAngle)
    const g = applyMat(rotY(sign * angle), G0)
    const off = i * 3
    positions[off] = g[0]
    positions[off + 1] = g[1]
    positions[off + 2] = g[2]
    // Use the stored Float32 trajectory for every derived quantity. This makes
    // full-run heat, snapshots and incremental scene replay use identical inputs.
    const gx = positions[off]
    const gy = positions[off + 1]
    const gz = positions[off + 2]
    sx += gx
    sy += gy
    sz += gz
    prefix[off] = sx
    prefix[off + 1] = sy
    prefix[off + 2] = sz
    kernel.deposit(heat, gx, gy, gz, dt)

    if ((i + 1) % stride === 0 || i === n - 1) {
      if (lastSnapshotIndex !== i) {
        snapshots.push(heat.slice())
        snapshotIndices.push(i)
        lastSnapshotIndex = i
      }
    }
  }

  const finalAngle = Math.min(targetAngle, omega * duration)
  const meta: SimulationMeta = {
    mode: 'single',
    duration,
    requestedDt: input.dt,
    dt,
    sampleCount: n,
    capped,
    neighborhoodDeg: input.neighborhoodDeg,
    heatW: kernel.w,
    heatH: kernel.h,
    omega,
    direction: cfg.direction,
    inputMode: cfg.inputMode,
    targetAngleRad: targetAngle,
    plannedActiveDuration,
    actualActiveDuration,
    holdDuration: Math.max(0, duration - actualActiveDuration),
    finalAngleRad: finalAngle,
    finalTurns: finalAngle / ONE_TURN,
  }

  return finalize('single', positions, prefix, heat, snapshots, snapshotIndices, kernel, meta)
}

export function buildDualSimulation(input: BuildInput): SimulationData {
  const cfg = input.dual
  if (!cfg) throw new Error('buildDualSimulation requires dual config')
  const duration = Math.max(0.5, input.duration)
  const { n, dt, capped } = prepareSamples(duration, input.dt)
  const kernel = buildKernel(input.neighborhoodDeg)
  const positions = new Float32Array(n * 3)
  const prefix = new Float64Array(n * 3)
  const heat = new Float32Array(kernel.w * kernel.h)
  const snapshots: Float32Array[] = [new Float32Array(kernel.w * kernel.h)]
  const snapshotIndices: number[] = [-1]
  const stride = Math.max(1, Math.ceil(n / SNAPSHOT_TARGET))
  const omega1 = Math.max(1e-6, cfg.omega1)
  // Preserve the exact signed inner/outer ratio (including zero and very
  // small values). The old 1e-5 floor was an arbitrary limit and made x:y
  // ratios disagree with the displayed value.
  const signedRatio = cfg.ratio
  const omega2 = cfg.speedMode === 'ratio' ? omega1 * signedRatio : cfg.omega2
  let sx = 0
  let sy = 0
  let sz = 0
  let lastSnapshotIndex = -1

  for (let i = 0; i < n; i += 1) {
    const t = i * dt
    // Workbench/Wadhwa two-frame convention: active body-to-lab
    // R = Rx(outer) Ry(inner), gravity in the sample frame is R^T g0.
    // g0 is kept at +Z so the app's coordinate convention (and initial top
    // marker) remains unchanged; this is the antipode of the -Z form and has
    // the same time-averaged magnitude.
    const a = omega1 * t
    const b = omega2 * t
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    const cb = Math.cos(b)
    const sb = Math.sin(b)
    const nx = -ca * sb
    const ny = sa
    const nz = ca * cb
    const g: [number, number, number] = [nx, ny, nz]
    const off = i * 3
    positions[off] = g[0]
    positions[off + 1] = g[1]
    positions[off + 2] = g[2]
    // Derive prefix sums and heat from the exact stored Float32 trajectory.
    const gx = positions[off]
    const gy = positions[off + 1]
    const gz = positions[off + 2]
    sx += gx
    sy += gy
    sz += gz
    prefix[off] = sx
    prefix[off + 1] = sy
    prefix[off + 2] = sz
    kernel.deposit(heat, gx, gy, gz, dt)

    if ((i + 1) % stride === 0 || i === n - 1) {
      if (lastSnapshotIndex !== i) {
        snapshots.push(heat.slice())
        snapshotIndices.push(i)
        lastSnapshotIndex = i
      }
    }
  }

  const meta: SimulationMeta = {
    mode: 'dual',
    duration,
    requestedDt: input.dt,
    dt,
    sampleCount: n,
    capped,
    neighborhoodDeg: input.neighborhoodDeg,
    heatW: kernel.w,
    heatH: kernel.h,
    omega1,
    omega2,
    ratio: omega2 / omega1,
    speedMode: cfg.speedMode,
    outerTurns: (omega1 * duration) / ONE_TURN,
    innerTurns: (omega2 * duration) / ONE_TURN,
  }

  return finalize('dual', positions, prefix, heat, snapshots, snapshotIndices, kernel, meta)
}


function rationalApproximation(value: number, maxDenominator = 32, tolerance = 1e-6): { p: number; q: number } | null {
  const x = Math.abs(value)
  if (!Number.isFinite(x)) return null
  if (x < 1e-12) return { p: 0, q: 1 }
  let h0 = 0
  let h1 = 1
  let k0 = 1
  let k1 = 0
  let b = x
  for (let i = 0; i < 64; i += 1) {
    const a = Math.floor(b)
    const h2 = a * h1 + h0
    const k2 = a * k1 + k0
    if (k2 > maxDenominator) break
    if (Math.abs(x - h2 / k2) <= tolerance * Math.max(1, x)) return { p: h2, q: k2 }
    h0 = h1
    h1 = h2
    k0 = k1
    k1 = k2
    const fraction = b - a
    if (fraction < 1e-12) break
    b = 1 / fraction
  }
  return null
}

export type TailResidualStatus = 'ok' | 'short' | 'no-period'

export interface TailResidualMean {
  value: number | null
  periodS: number | null
  status: TailResidualStatus
}

/**
 * Mean cumulative residual |ḡ(t)| over the last complete rotation/common
 * period contained in the final 10% of a run. The endpoint itself can cancel
 * to ~0 at an integer-turn boundary; averaging the whole final period avoids
 * reporting that single-sample zero as a tail value. If one period exceeds the
 * 10% tail window (or a dual schedule has no common period), no value is shown.
 */
export function tailResidualMean(
  sim: SimulationData,
  fraction = 0.1,
): TailResidualMean {
  const duration = Math.max(0, sim.duration)
  const tailWindow = duration * Math.max(0, Math.min(0.5, fraction))
  let period: number | null = null
  let status: TailResidualStatus = 'ok'

  if (sim.mode === 'single') {
    const omega = Math.abs(sim.meta.omega ?? 0)
    if (omega > 1e-12) period = ONE_TURN / omega
    const target = sim.meta.targetAngleRad ?? 0
    const hold = sim.meta.holdDuration ?? 0
    if (period === null || target + 1e-9 < ONE_TURN) {
      status = 'short'
    } else if (hold > 1e-6) {
      status = 'no-period'
    }
  } else {
    const omega1 = Math.abs(sim.meta.omega1 ?? 0)
    const omega2 = Math.abs(sim.meta.omega2 ?? 0)
    if (omega1 > 1e-12) {
      const ratio = rationalApproximation(omega2 / omega1)
      if (ratio) {
        period = (ONE_TURN * ratio.q) / omega1
      } else if (omega2 > 1e-12) {
        status = 'no-period'
      }
    }
    if (period === null && status !== 'no-period') status = 'short'
  }

  if (period === null) {
    return { value: null, periodS: null, status }
  }
  if (status === 'ok' && period > tailWindow + 1e-9) status = 'short'
  if (status !== 'ok' || duration <= 0 || period <= 0) {
    return { value: null, periodS: period, status }
  }

  const start = Math.max(0, duration - period)
  const steps = Math.max(128, Math.min(4096, Math.ceil(period / Math.max(sim.dt, 1e-6))))
  let weighted = 0
  let totalWeight = 0
  for (let i = 0; i <= steps; i += 1) {
    const weight = i === 0 || i === steps ? 0.5 : 1
    weighted += residualAtTime(sim, start + (period * i) / steps) * weight
    totalWeight += weight
  }
  return {
    value: totalWeight > 0 ? weighted / totalWeight : null,
    periodS: period,
    status: 'ok',
  }
}

export function indexAtTime(sim: SimulationData, t: number): number {
  return clamp(Math.floor(t / sim.dt + 1e-9), 0, sim.sampleCount - 1)
}

export function gravityAtTime(sim: SimulationData, t: number): [number, number, number] {
  const index = indexAtTime(sim, t)
  const off = index * 3
  return [sim.positions[off], sim.positions[off + 1], sim.positions[off + 2]]
}

export function idealGyroAtTime(sim: SimulationData, t: number): [number, number, number] {
  if (sim.mode === 'single') {
    const omega = sim.meta.omega ?? 0
    const active = sim.meta.actualActiveDuration ?? 0
    if (t >= active - 1e-9) return [0, 0, 0]
    const sign = sim.meta.direction === 'cw' ? 1 : -1
    return [0, sign * omega, 0]
  }
  const omega1 = sim.meta.omega1 ?? 0
  const omega2 = sim.meta.omega2 ?? 0
  // Active body-to-lab R = Rx(ω₁t) Ry(ω₂t).  The body frame sees the
  // outer X rate projected through the inner Y angle, plus the inner Y rate.
  const inner = omega2 * t
  return [
    omega1 * Math.cos(inner),
    omega2,
    omega1 * Math.sin(inner),
  ]
}

export function idealSpecificForceAtTime(
  sim: SimulationData,
  t: number,
): [number, number, number] {
  const [gx, gy, gz] = gravityAtTime(sim, t)
  const magnitude = 9.80665
  // An ideal accelerometer measures specific force, opposite the gravity
  // direction defined by the simulator.
  return [-gx * magnitude, -gy * magnitude, -gz * magnitude]
}

export function residualAtTime(sim: SimulationData, t: number): number {
  const index = indexAtTime(sim, t)
  return recordResidual(sim.prefix, sim.positions, index)
}

export function residualAtIndex(sim: SimulationData, index: number): number {
  return recordResidual(
    sim.prefix,
    sim.positions,
    clamp(index, 0, sim.sampleCount - 1),
  )
}

export function turnsAtTime(
  sim: SimulationData,
  t: number,
): { single: number; outer: number; inner: number } {
  if (sim.mode === 'single') {
    const omega = sim.meta.omega ?? 0
    const target = sim.meta.targetAngleRad ?? 0
    return {
      single: Math.min(omega * t, target) / ONE_TURN,
      outer: 0,
      inner: 0,
    }
  }
  return {
    single: 0,
    outer: ((sim.meta.omega1 ?? 0) * t) / ONE_TURN,
    inner: ((sim.meta.omega2 ?? 0) * t) / ONE_TURN,
  }
}

export function centrifugalForSingle(single: SingleConfig, eccentricityMm: number): number {
  const rM = Math.max(0, eccentricityMm) / 1000
  return (rM * single.omega * single.omega) / 9.80665
}

export function centrifugalForDual(dual: DualConfig, eccentricityMm: number): number {
  const rM = Math.max(0, eccentricityMm) / 1000
  const omega2 =
    dual.speedMode === 'ratio' ? dual.omega1 * dual.ratio : dual.omega2
  const omegaEff = Math.hypot(dual.omega1, omega2)
  return (rM * omegaEff * omegaEff) / 9.80665
}
