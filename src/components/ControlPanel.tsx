import { memo, useMemo } from 'react'
import { useI18n } from '../i18n'
import { DEG, ONE_TURN } from '../physics/math'
import {
  fromRadPerSec,
  toRadPerSec,
  turnsToDegrees,
  unitLabel,
} from '../presets'
import type {
  AngularUnit,
  DualConfig,
  GlobalConfig,
  SingleConfig,
} from '../types'
import { Icon } from './Icon'
import { Badge, PanelSection, RangeField, Segmented } from './ui'

const SPEED_MIN = 0.1 * DEG
const SPEED_MAX = 400 * DEG
const DURATION_MAX = 604800

interface ControlPanelProps {
  global: GlobalConfig
  single: SingleConfig
  dual: DualConfig
  sampleCount: number
  effectiveDt: number
  capped: boolean
  buildMs: number | null
  computing: boolean
  onGlobalChange: (patch: Partial<GlobalConfig>) => void
  onSingleChange: (patch: Partial<SingleConfig>) => void
  onDualChange: (patch: Partial<DualConfig>) => void
  onReset: () => void
}

function speedStep(unit: AngularUnit): number {
  if (unit === 'deg') return 0.001
  if (unit === 'rpm') return 0.0001
  return 0.00001
}

function speedDigits(_unit: AngularUnit): number {
  return 6
}

function ControlPanelBase({
  global,
  single,
  dual,
  sampleCount,
  effectiveDt,
  capped,
  buildMs,
  computing,
  onGlobalChange,
  onSingleChange,
  onDualChange,
  onReset,
}: ControlPanelProps) {
  const { t, num } = useI18n()
  const unit = global.unit
  const speedMin = fromRadPerSec(SPEED_MIN, unit)
  const speedMax = fromRadPerSec(SPEED_MAX, unit)
  const step = speedStep(unit)
  const digits = speedDigits(unit)
  const omega1Display = fromRadPerSec(dual.omega1, unit)
  const omega2Display = fromRadPerSec(
    dual.speedMode === 'ratio' ? dual.omega1 * dual.ratio : dual.omega2,
    unit,
  )
  const singleOmegaDisplay = fromRadPerSec(single.omega, unit)
  const ratioX = dual.ratioX ?? 1
  const ratioY = dual.ratioY ?? dual.ratio
  const targetAngleRad =
    single.inputMode === 'angle' ? single.turns * ONE_TURN : single.omega * single.activeDuration
  const activeTime =
    single.inputMode === 'angle' ? targetAngleRad / Math.max(single.omega, 1e-9) : single.activeDuration
  const derivedAngleDeg = single.inputMode === 'duration' ? single.omega * single.activeDuration * (180 / Math.PI) : turnsToDegrees(single.turns)

  const unitOptions = useMemo(
    () => [
      { value: 'deg' as AngularUnit, label: '°/s' },
      { value: 'rpm' as AngularUnit, label: 'rpm' },
      { value: 'rad' as AngularUnit, label: 'rad/s' },
    ],
    [],
  )

  return (
    <aside className="control-panel panel" aria-label={t('control.panelTitle')}>
      <div className="panel-header control-header">
        <div>
          <div className="eyebrow">{t('control.panelSub')}</div>
          <h2 className="panel-title">{t('control.panelTitle')}</h2>
        </div>
        <div className="control-status">
          {computing ? (
            <Badge tone="amber" dot>
              {t('header.computing')}
            </Badge>
          ) : (
            <Badge tone="green" dot>
              {t('header.synced')}
            </Badge>
          )}
        </div>
      </div>

      <div className="control-scroll">
        <PanelSection icon="sliders" title={t('control.global')}>
          <RangeField
            label={t('control.duration')}
            help={t('control.durationHelp')}
            value={global.duration}
            min={1}
            max={DURATION_MAX}
            step={1}
            unit="s"
            digits={0}
            onChange={(value) => onGlobalChange({ duration: Math.round(value) })}
            accent="neutral"
          />
          <RangeField
            label={t('control.dt')}
            help={t('control.dtHelp')}
            value={global.dt}
            min={0.002}
            max={0.2}
            step={0.001}
            unit="s"
            digits={3}
            onChange={(value) => onGlobalChange({ dt: value })}
            accent="neutral"
          />
          <RangeField
            label={t('control.eccentricity')}
            help={t('control.eccentricityHelp')}
            value={global.eccentricityMm}
            min={0}
            max={100}
            step={1}
            unit="mm"
            digits={0}
            onChange={(value) => onGlobalChange({ eccentricityMm: value })}
            accent="neutral"
          />
          <RangeField
            label={t('control.neighborhood')}
            help={t('control.neighborhoodHelp')}
            value={global.neighborhoodDeg}
            min={2}
            max={30}
            step={0.5}
            unit="°"
            digits={1}
            onChange={(value) => onGlobalChange({ neighborhoodDeg: value })}
            accent="neutral"
          />
          <div className="field-block">
            <div className="field-label">{t('control.unit')}</div>
            <Segmented
              value={unit}
              options={unitOptions}
              onChange={(value) => onGlobalChange({ unit: value })}
              size="sm"
              ariaLabel={t('control.unit')}
            />
            <p className="field-help">{t('control.unitHelp')}</p>
          </div>

          <div className="sample-meta">
            <div className="sample-meta-row">
              <span>{t('control.sampleCount')}</span>
              <strong>{num(sampleCount, 0)}</strong>
            </div>
            <div className="sample-meta-row">
              <span>{t('control.effectiveDt')}</span>
              <strong>{num(effectiveDt, 4)} s</strong>
            </div>
            {capped ? <p className="sample-cap">{t('control.cappedNote')}</p> : null}
            {buildMs !== null ? (
              <p className="sample-build">{t('stage.computeMs', { value: num(buildMs, 0) })}</p>
            ) : null}
          </div>
        </PanelSection>

        <PanelSection
          icon="target"
          title={t('control.singleGroup')}
          subtitle={t('control.singleGroupSub')}
          className="mode-section single-section"
        >
          <div className="fixed-start">
            <span>{t('control.startFixed')}</span>
            <strong>{t('control.startFixedValue')}</strong>
          </div>

          <div className="field-block">
            <div className="field-label">{t('control.direction')}</div>
            <Segmented
              value={single.direction}
              options={[
                { value: 'cw', label: t('control.cw') },
                { value: 'ccw', label: t('control.ccw') },
              ]}
              onChange={(value) => onSingleChange({ direction: value })}
              size="sm"
              ariaLabel={t('control.direction')}
            />
            <p className="field-help">{t('control.directionView')}</p>
          </div>

          <div className="field-block">
            <div className="field-label">{t('control.inputMode')}</div>
            <Segmented
              value={single.inputMode}
              options={[
                { value: 'angle', label: t('control.angleMode') },
                { value: 'duration', label: t('control.durationMode') },
              ]}
              onChange={(value) => onSingleChange({ inputMode: value })}
              size="sm"
              ariaLabel={t('control.inputMode')}
            />
          </div>

          {single.inputMode === 'angle' ? (
            <>
              <RangeField
                label={t('control.turns')}
                help={t('control.turnsHelp')}
                value={single.turns}
                min={0.05}
                max={100}
                step={0.05}
                unit={t('common.turns')}
                digits={2}
                onChange={(value) => onSingleChange({ turns: value })}
                accent="amber"
              />
              <div className="quick-angle-row">
                {[0.25, 0.75, 1].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`quick-chip ${Math.abs(single.turns - value) < 1e-6 ? 'active' : ''}`}
                    onClick={() => onSingleChange({ turns: value })}
                  >
                    {value === 0.25 ? '¼' : value === 0.75 ? '¾' : '1'} · {num(value * 360, 0)}°
                  </button>
                ))}
              </div>
              <div className="derived-line">
                <Icon name="clock" size={13} />
                <span>
                  {t('control.angleValue', { value: num(single.turns * 360, 1) })} ·{' '}
                  {t('control.derivedTime', { value: num(activeTime, 1) })}
                </span>
              </div>
            </>
          ) : (
            <>
              <RangeField
                label={t('control.spinDuration')}
                help={t('control.spinDurationHelp')}
                value={single.activeDuration}
                min={1}
                max={DURATION_MAX}
                step={1}
                unit="s"
                digits={0}
                onChange={(value) => onSingleChange({ activeDuration: value })}
                accent="amber"
              />
              <div className="derived-line">
                <Icon name="rotate" size={13} />
                <span>{t('control.derivedAngle', { value: num(derivedAngleDeg, 0) })}</span>
              </div>
            </>
          )}

          <RangeField
            label={t('control.omega')}
            help={t('control.omegaHelp')}
            value={singleOmegaDisplay}
            min={speedMin}
            max={speedMax}
            step={step}
            unit={unitLabel(unit)}
            digits={digits}
            onChange={(value) => onSingleChange({ omega: toRadPerSec(value, unit) })}
            accent="amber"
          />
          <p className="hold-note">{t('control.holdNote')}</p>
        </PanelSection>

        <PanelSection
          icon="rotate"
          title={t('control.dualGroup')}
          subtitle={t('control.dualGroupSub')}
          className="mode-section dual-section"
        >
          <div className="field-block">
            <div className="field-label">{t('control.speedMode')}</div>
            <Segmented
              value={dual.speedMode}
              options={[
                { value: 'ratio', label: t('control.ratioLinked') },
                { value: 'independent', label: t('control.independent') },
              ]}
              onChange={(value) => onDualChange({ speedMode: value })}
              size="sm"
              ariaLabel={t('control.speedMode')}
            />
          </div>

          <RangeField
            label={t('control.outerOmega')}
            help={t('control.outerOmegaHelp')}
            value={omega1Display}
            min={speedMin}
            max={speedMax}
            step={step}
            unit={unitLabel(unit)}
            digits={digits}
            onChange={(value) => onDualChange({ omega1: toRadPerSec(value, unit) })}
            accent="teal"
          />

          {dual.speedMode === 'ratio' ? (
            <div className="field-block">
              <div className="field-label">{t('control.ratio')}</div>
              <div className="ratio-pair">
                <RangeField
                  compact
                  label={t('control.ratioX')}
                  value={ratioX}
                  min={0.000001}
                  max={1000}
                  step={0.000001}
                  unit=""
                  digits={6}
                  onChange={(value) =>
                    onDualChange({
                      ratioX: value,
                      ratioY,
                      ratio: value !== 0 ? ratioY / value : dual.ratio,
                    })
                  }
                  accent="teal"
                />
                <span className="ratio-colon">:</span>
                <RangeField
                  compact
                  label={t('control.ratioY')}
                  value={ratioY}
                  min={-1000}
                  max={1000}
                  step={0.000001}
                  unit=""
                  digits={6}
                  onChange={(value) =>
                    onDualChange({
                      ratioX,
                      ratioY: value,
                      ratio: ratioX !== 0 ? value / ratioX : dual.ratio,
                    })
                  }
                  accent="teal"
                />
              </div>
              <p className="field-help">{t('control.ratioHelp')}</p>
            </div>
          ) : (
            <RangeField
              label={t('control.innerOmega')}
              help={t('control.innerOmegaHelp')}
              value={omega2Display}
              min={speedMin}
              max={speedMax}
              step={step}
              unit={unitLabel(unit)}
              digits={digits}
              onChange={(value) => onDualChange({ omega2: toRadPerSec(value, unit) })}
              accent="teal"
            />
          )}

          <div className="dual-derived">
            <span>
              ω₂ = <strong>{num(omega2Display, digits)}</strong> {unitLabel(unit)}
              {dual.speedMode === 'ratio' && dual.ratio < 0 ? ` · ${t('control.counterRotating')}` : ''}
            </span>
            {dual.speedMode === 'ratio' ? (
              <span>{t('control.gamma', { value: num(dual.ratio, 6) })}</span>
            ) : null}
            <span>
              {t('common.outerAxis')} {num((dual.omega1 * 180) / Math.PI, 1)}°/s ·{' '}
              {t('common.innerAxis')}{' '}
              {num(
                ((dual.speedMode === 'ratio' ? dual.omega1 * dual.ratio : dual.omega2) * 180) /
                  Math.PI,
                1,
              )}
              °/s
            </span>
          </div>

          <div className="axis-formula">
            <span>{t('control.axisOrder')}</span>
            <code>{t('control.axisOrderValue')}</code>
          </div>
        </PanelSection>

        <div className="control-footer">
          <button type="button" className="reset-button" onClick={onReset}>
            <Icon name="replay" size={15} />
            {t('control.resetAll')}
          </button>
          <p>{t('control.sectionHelp')}</p>
          <p className="kernel-note">{t('control.kernelNote')}</p>
        </div>
      </div>
    </aside>
  )
}

export const ControlPanel = memo(ControlPanelBase)
