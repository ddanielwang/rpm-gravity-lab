import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { useI18n } from '../i18n'
import { turnsAtTime, type SimulationData } from '../physics/simulation'
import type { RpmScene } from '../three/RpmScene'
import type {
  LayerState,
  LiveStats,
  SphereBackground,
  SphereFill,
  StageMode,
  ViewPreset,
} from '../types'
import { Icon } from './Icon'
import { RangeField, Segmented, ToggleChip } from './ui'
import { SphereView } from './SphereView'

const ZERO_STATS: LiveStats = { coverage: 0, maxDwell: 0, peakMean: 0 }

interface StageProps {
  single: SimulationData | null
  dual: SimulationData | null
  duration: number
  currentTime: number
  timeRef: MutableRefObject<number>
  playing: boolean
  speed: number
  stageMode: StageMode
  view: ViewPreset
  layers: LayerState
  sphereBackground: SphereBackground
  onSphereBackground: (value: SphereBackground) => void
  sphereFill: SphereFill
  onSphereFill: (value: SphereFill) => void
  referenceGrid: boolean
  onReferenceGrid: (value: boolean) => void
  showCurrentVector: boolean
  onShowCurrentVector: (value: boolean) => void
  showCumulativeVector: boolean
  onShowCumulativeVector: (value: boolean) => void
  computing: boolean
  buildMs: number | null
  onPlay: () => void
  onPause: () => void
  onReplay: () => void
  onSeek: (value: number) => void
  onSpeed: (value: number) => void
  onStageMode: (mode: StageMode) => void
  onView: (view: ViewPreset) => void
  onLayers: (layers: LayerState) => void
  onLiveStats: (stats: { single: LiveStats; dual: LiveStats }) => void
}

export function Stage({
  single,
  dual,
  duration,
  currentTime,
  timeRef,
  playing,
  speed,
  stageMode,
  view,
  layers,
  sphereBackground,
  onSphereBackground,
  sphereFill,
  onSphereFill,
  referenceGrid,
  onReferenceGrid,
  showCurrentVector,
  onShowCurrentVector,
  showCumulativeVector,
  onShowCumulativeVector,
  computing,
  buildMs,
  onPlay,
  onPause,
  onReplay,
  onSeek,
  onSpeed,
  onStageMode,
  onView,
  onLayers,
  onLiveStats,
}: StageProps) {
  const { t, num } = useI18n()
  const singleSceneRef = useRef<RpmScene | null>(null)
  const dualSceneRef = useRef<RpmScene | null>(null)
  const wasPlayingRef = useRef(false)

  const publishStats = useCallback(() => {
    onLiveStats({
      single: singleSceneRef.current?.getStats() ?? ZERO_STATS,
      dual: dualSceneRef.current?.getStats() ?? ZERO_STATS,
    })
  }, [onLiveStats])

  useEffect(() => {
    const timer = window.setInterval(publishStats, 240)
    return () => window.clearInterval(timer)
  }, [publishStats])

  // A rebuilt simulation resets the heat grid; publish its true initial stats
  // promptly even when the new run auto-plays immediately.
  useEffect(() => {
    if (!single && !dual) return
    const immediate = window.setTimeout(publishStats, 0)
    const settled = window.setTimeout(publishStats, 90)
    return () => {
      window.clearTimeout(immediate)
      window.clearTimeout(settled)
    }
  }, [single, dual, publishStats])

  // Paused seeks and the end-of-run state need a prompt UI refresh instead of
  // waiting for the next low-frequency interval.
  useEffect(() => {
    if (playing) return
    const immediate = window.setTimeout(publishStats, 0)
    const settled = window.setTimeout(publishStats, 90)
    return () => {
      window.clearTimeout(immediate)
      window.clearTimeout(settled)
    }
  }, [currentTime, playing, publishStats])

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0
  const progressStyle = { '--progress': `${Math.min(100, Math.max(0, progress))}%` } as React.CSSProperties
  const singleTurns = single ? turnsAtTime(single, currentTime) : { single: 0, outer: 0, inner: 0 }
  const dualTurns = dual ? turnsAtTime(dual, currentTime) : { single: 0, outer: 0, inner: 0 }
  const isLoading = !single || !dual

  const viewOptions: Array<{ value: ViewPreset; label: string }> = [
    { value: 'oblique', label: t('stage.oblique') },
    { value: 'front', label: t('stage.front') },
    { value: 'side', label: t('stage.side') },
    { value: 'north', label: t('stage.north') },
    { value: 'south', label: t('stage.south') },
  ]

  return (
    <main className={`stage-panel panel mode-${stageMode}`} aria-label={t('stage.panelTitle')}>
      <div className="stage-head">
        <div className="stage-title-wrap">
          <div className="eyebrow">{t('stage.panelSub')}</div>
          <h2 className="panel-title">{t('stage.panelTitle')}</h2>
          <p className="stage-sub">
            {t('stage.syncNote')} · SO(3) · WebGL
            {buildMs !== null ? ` · ${t('stage.computeMs', { value: num(buildMs, 0) })}` : ''}
          </p>
        </div>

        <div className="stage-controls">
          <Segmented
            value={stageMode}
            options={[
              { value: 'compare', label: t('stage.compare') },
              { value: 'single', label: t('stage.single') },
              { value: 'dual', label: t('stage.dual') },
            ]}
            onChange={onStageMode}
            size="sm"
            ariaLabel={t('stage.panelTitle')}
          />
          <div className="view-switch" role="group" aria-label={t('stage.view')}>
            <span className="view-label">
              <Icon name="camera" size={13} />
              {t('stage.view')}
            </span>
            {viewOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`view-chip ${view === option.value ? 'active' : ''}`}
                onClick={() => onView(option.value)}
                title={option.label}
              >
                {option.label}
              </button>
            ))}
            <button
              type="button"
              className="view-chip reset"
              onClick={() => onView('oblique')}
              title={t('stage.viewReset')}
            >
              <Icon name="replay" size={12} />
              {t('stage.viewReset')}
            </button>
          </div>
        </div>
      </div>

      <div className="sphere-render-bar" role="group" aria-label={t('stage.renderOptions')}>
        <div className="view-switch sphere-bg-switch" role="group" aria-label={t('stage.background')}>
          <span className="view-label">{t('stage.background')}</span>
          {(['white', 'transparent'] as SphereBackground[]).map((value) => (
            <button
              key={value}
              type="button"
              className={`view-chip ${sphereBackground === value ? 'active' : ''}`}
              onClick={() => onSphereBackground(value)}
              aria-pressed={sphereBackground === value}
            >
              {value === 'white' ? t('stage.white') : t('stage.transparent')}
            </button>
          ))}
        </div>
        <div className="view-switch" role="group" aria-label={t('stage.sphereFill')}>
          <span className="view-label">{t('stage.sphereFill')}</span>
          {(['white', 'transparent'] as SphereFill[]).map((value) => (
            <button
              key={value}
              type="button"
              className={`view-chip ${sphereFill === value ? 'active' : ''}`}
              onClick={() => onSphereFill(value)}
              aria-pressed={sphereFill === value}
            >
              {value === 'white' ? t('stage.sphereWhite') : t('stage.sphereTransparent')}
            </button>
          ))}
        </div>
        <div className="view-switch" role="group" aria-label={t('stage.referenceGrid')}>
          <span className="view-label">{t('stage.referenceGrid')}</span>
          {[true, false].map((value) => (
            <button
              key={String(value)}
              type="button"
              className={`view-chip ${referenceGrid === value ? 'active' : ''}`}
              onClick={() => onReferenceGrid(value)}
              aria-pressed={referenceGrid === value}
            >
              {value ? t('stage.show') : t('stage.hide')}
            </button>
          ))}
        </div>
        <div className="layer-toggles sphere-layer-switch" role="group" aria-label={t('stage.layers')}>
          <span className="layer-label">
            <Icon name="layers" size={14} />
            {t('stage.layers')}
          </span>
          <ToggleChip
            label={t('stage.heat')}
            checked={layers.heat}
            onChange={(value) => onLayers({ ...layers, heat: value })}
            accent="amber"
            icon="spark"
          />
          <ToggleChip
            label={t('stage.path')}
            checked={layers.path}
            onChange={(value) => onLayers({ ...layers, path: value })}
            accent="teal"
            icon="orbit"
          />
        </div>
        {sphereFill === 'transparent' ? (
          <div className="view-switch vector-switch">
            <span className="view-label">{t('stage.vectors')}</span>
            <label className="vector-check">
              <input type="checkbox" checked={showCurrentVector} onChange={(event) => onShowCurrentVector(event.target.checked)} />
              <i className="vector-swatch current" aria-hidden="true" />
              {t('stage.currentVector')}
            </label>
            <label className="vector-check">
              <input type="checkbox" checked={showCumulativeVector} onChange={(event) => onShowCumulativeVector(event.target.checked)} />
              <i className="vector-swatch cumulative" aria-hidden="true" />
              {t('stage.cumulativeVector')}
            </label>
          </div>
        ) : null}
      </div>

      <div className={`sphere-grid ${stageMode}`}>
        {single ? (
          <SphereView
            mode="single"
            sim={single}
            timeRef={timeRef}
            currentTime={currentTime}
            view={view}
            layers={layers}
            background={sphereBackground}
            sphereFill={sphereFill}
            referenceGrid={referenceGrid}
            showCurrentVector={showCurrentVector}
            showCumulativeVector={showCumulativeVector}
            sceneRef={singleSceneRef}
            hidden={stageMode === 'dual'}
          />
        ) : (
          <div className="sphere-skeleton" />
        )}
        {dual ? (
          <SphereView
            mode="dual"
            sim={dual}
            timeRef={timeRef}
            currentTime={currentTime}
            view={view}
            layers={layers}
            background={sphereBackground}
            sphereFill={sphereFill}
            referenceGrid={referenceGrid}
            showCurrentVector={showCurrentVector}
            showCumulativeVector={showCumulativeVector}
            sceneRef={dualSceneRef}
            hidden={stageMode === 'single'}
          />
        ) : (
          <div className="sphere-skeleton" />
        )}

        {isLoading ? (
          <div className="stage-loader">
            <div className="loader-orbit">
              <span className="loader-core" />
              <span className="loader-ring ring-1" />
              <span className="loader-ring ring-2" />
              <span className="loader-ring ring-3" />
            </div>
            <h3>{t('stage.loadingTitle')}</h3>
            <p>{t('stage.loadingSub')}</p>
          </div>
        ) : null}

        {computing && !isLoading ? (
          <div className="recompute-pill">
            <span className="mini-spinner" />
            {t('stage.computing')}
          </div>
        ) : null}
      </div>

      <div className="transport">
        <div className="transport-main">
          <button
            type="button"
            className="play-button"
            onClick={playing ? onPause : onPlay}
            aria-label={t('aria.playPause')}
            title={playing ? t('stage.pause') : t('stage.play')}
          >
            <Icon name={playing ? 'pause' : 'play'} size={20} />
          </button>
          <button
            type="button"
            className="replay-button"
            onClick={onReplay}
            aria-label={t('aria.replay')}
            title={t('stage.replay')}
          >
            <Icon name="replay" size={16} />
          </button>

          <div className="time-display">
            <span className="time-current">{num(currentTime, 2)}</span>
            <span className="time-total">/ {num(duration, 2)} s</span>
          </div>

          <div className="timeline-wrap">
            <div className="timeline-labels">
              <span>{t('stage.timeline')}</span>
              <span>
                {single ? t('stage.turnSingle', { value: num(singleTurns.single, 2) }) : ''}
                <span className="label-sep">·</span>
                {dual
                  ? t('stage.turnDual', {
                      outer: num(dualTurns.outer, 2),
                      inner: num(dualTurns.inner, 2),
                    })
                  : ''}
              </span>
            </div>
            <input
              type="range"
              className="timeline-range"
              min={0}
              max={duration}
              step={0.01}
              value={Math.min(duration, currentTime)}
              style={progressStyle}
              aria-label={t('stage.timeline')}
              onPointerDown={() => {
                wasPlayingRef.current = playing
                if (playing) onPause()
              }}
              onChange={(event) => onSeek(Number(event.target.value))}
              onPointerUp={() => {
                if (wasPlayingRef.current && timeRef.current < duration) onPlay()
                wasPlayingRef.current = false
              }}
            />
          </div>

          <div className="speed-control">
            <RangeField
              compact
              label={t('stage.speed')}
              value={speed}
              min={0.1}
              max={1000}
              step={0.1}
              unit="×"
              digits={2}
              onChange={onSpeed}
              accent="amber"
            />
          </div>
        </div>

        <div className="transport-meta">
          <div className="sync-note">
            <span className="sync-dot" />
            {t('stage.syncNote')}
          </div>
        </div>
      </div>
    </main>
  )
}
