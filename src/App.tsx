import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from './i18n'
import {
  buildDualSimulation,
  buildSingleSimulation,
  type SimulationData,
} from './physics/simulation'
import {
  DEFAULT_DUAL,
  DEFAULT_GLOBAL,
  DEFAULT_SINGLE,
  PRESETS,
} from './presets'
import type {
  SphereBackground,
  SphereFill,
  DualConfig,
  GlobalConfig,
  LayerState,
  LiveStats,
  SingleConfig,
  SpeedOption,
  StageMode,
  ViewPreset,
} from './types'
import { Header } from './components/Header'
import { ControlPanel } from './components/ControlPanel'
import { Stage } from './components/Stage'
import { AnalysisPanel } from './components/AnalysisPanel'
import { CoordinateModal } from './components/CoordinateModal'
import { ExperimentReportModal } from './components/ExperimentReportModal'
import { FigureLab } from './components/FigureLab'
import { Icon } from './components/Icon'

interface SimulationBundle {
  single: SimulationData
  dual: SimulationData
  buildMs: number
}

const ZERO_STATS: LiveStats = { coverage: 0, maxDwell: 0, peakMean: 0 }
const INITIAL_LAYERS: LayerState = { heat: true, path: true, vector: true }

interface ToastMessage {
  id: number
  text: string
  tone: 'success' | 'error'
}

export default function App() {
  const { t, num } = useI18n()

  const [globalCfg, setGlobalCfg] = useState<GlobalConfig>({ ...DEFAULT_GLOBAL })
  const [singleCfg, setSingleCfg] = useState<SingleConfig>({ ...DEFAULT_SINGLE })
  const [dualCfg, setDualCfg] = useState<DualConfig>({ ...DEFAULT_DUAL })
  const [sims, setSims] = useState<SimulationBundle | null>(null)
  const [computing, setComputing] = useState(true)
  const [buildError, setBuildError] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<SpeedOption>(1)
  const [currentTime, setCurrentTime] = useState(0)
  const [stageMode, setStageMode] = useState<StageMode>('compare')
  const [view, setView] = useState<ViewPreset>('oblique')
  const [layers, setLayers] = useState<LayerState>(INITIAL_LAYERS)
  const [sphereBackground, setSphereBackground] = useState<SphereBackground>('white')
  const [sphereFill, setSphereFill] = useState<SphereFill>('white')
  const [referenceGrid, setReferenceGrid] = useState(true)
  const [showCurrentVector, setShowCurrentVector] = useState(true)
  const [showCumulativeVector, setShowCumulativeVector] = useState(true)
  const [liveStats, setLiveStats] = useState({ single: ZERO_STATS, dual: ZERO_STATS })
  const [guideOpen, setGuideOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [figureOpen, setFigureOpen] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)

  const timeRef = useRef(0)
  const playingRef = useRef(false)
  const speedRef = useRef<SpeedOption>(1)
  const durationRef = useRef(globalCfg.duration)
  const pendingPlayRef = useRef(true)
  const hasBuiltRef = useRef(false)

  // Keep all visible timelines bound to the data currently on screen. During a
  // debounced rebuild this remains the previous duration, avoiding a chart or
  // scrubbing range that mixes new parameters with old simulation data.
  const dataDuration = sims?.single.duration ?? globalCfg.duration

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ id: Date.now(), text, tone })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    document.title = t('app.documentTitle')
  }, [t])

  useEffect(() => {
    playingRef.current = playing
  }, [playing])

  useEffect(() => {
    speedRef.current = speed
  }, [speed])

  useEffect(() => {
    durationRef.current = dataDuration
  }, [dataDuration])

  // Rebuild precomputed paths and heat snapshots when physics inputs change.
  useEffect(() => {
    setComputing(true)
    setBuildError(null)
    const delay = hasBuiltRef.current ? 150 : 40
    const timer = window.setTimeout(() => {
      try {
        const started = performance.now()
        const single = buildSingleSimulation({
          duration: globalCfg.duration,
          dt: globalCfg.dt,
          neighborhoodDeg: globalCfg.neighborhoodDeg,
          single: singleCfg,
        })
        const dual = buildDualSimulation({
          duration: globalCfg.duration,
          dt: globalCfg.dt,
          neighborhoodDeg: globalCfg.neighborhoodDeg,
          dual: dualCfg,
        })
        const buildMs = performance.now() - started
        setSims({ single, dual, buildMs })
        durationRef.current = single.duration
        setLiveStats({ single: ZERO_STATS, dual: ZERO_STATS })
        timeRef.current = 0
        setCurrentTime(0)
        setComputing(false)
        setBuildError(null)
        hasBuiltRef.current = true
        const shouldPlay = pendingPlayRef.current
        pendingPlayRef.current = false
        setPlaying(shouldPlay)
      } catch (error) {
        console.error('Simulation build failed', error)
        setComputing(false)
        setBuildError(error instanceof Error ? error.message : String(error))
        setPlaying(false)
      }
    }, delay)
    return () => window.clearTimeout(timer)
  }, [
    globalCfg.duration,
    globalCfg.dt,
    globalCfg.neighborhoodDeg,
    singleCfg,
    dualCfg,
  ])

  // Shared playback clock for the synchronized twin spheres.
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastUi = last
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const delta = Math.min(0.1, (now - last) / 1000)
      last = now
      if (!playingRef.current) return
      const duration = durationRef.current
      let next = timeRef.current + delta * speedRef.current
      if (next >= duration) {
        next = duration
        timeRef.current = next
        playingRef.current = false
        setPlaying(false)
        setCurrentTime(next)
        return
      }
      timeRef.current = next
      if (now - lastUi >= 80) {
        setCurrentTime(next)
        lastUi = now
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const stopForEdit = useCallback(() => {
    pendingPlayRef.current = false
    setPlaying(false)
  }, [])

  const handleGlobalChange = useCallback(
    (patch: Partial<GlobalConfig>) => {
      stopForEdit()
      setGlobalCfg((prev) => ({ ...prev, ...patch }))
    },
    [stopForEdit],
  )

  const handleSingleChange = useCallback(
    (patch: Partial<SingleConfig>) => {
      stopForEdit()
      setSingleCfg((prev) => ({ ...prev, ...patch }))
    },
    [stopForEdit],
  )

  const handleDualChange = useCallback(
    (patch: Partial<DualConfig>) => {
      stopForEdit()
      setDualCfg((prev) => ({ ...prev, ...patch }))
    },
    [stopForEdit],
  )

  const handleReset = useCallback(() => {
    pendingPlayRef.current = true
    setPlaying(false)
    setGlobalCfg({ ...DEFAULT_GLOBAL })
    setSingleCfg({ ...DEFAULT_SINGLE })
    setDualCfg({ ...DEFAULT_DUAL })
    setLayers(INITIAL_LAYERS)
    setStageMode('compare')
    setView('oblique')
    showToast(t('toast.reset'))
  }, [showToast, t])

  const handleLiveStats = useCallback(
    (stats: { single: LiveStats; dual: LiveStats }) => {
      setLiveStats(stats)
    },
    [],
  )

  const handlePlay = useCallback(() => {
    if (timeRef.current >= durationRef.current - 1e-6) {
      timeRef.current = 0
      setCurrentTime(0)
    }
    setPlaying(true)
  }, [])

  const handlePause = useCallback(() => {
    setPlaying(false)
  }, [])

  const handleReplay = useCallback(() => {
    timeRef.current = 0
    setCurrentTime(0)
    setPlaying(true)
  }, [])

  const handleSeek = useCallback((value: number) => {
    const clamped = Math.min(durationRef.current, Math.max(0, value))
    timeRef.current = clamped
    setCurrentTime(clamped)
    if (clamped >= durationRef.current - 1e-6) {
      playingRef.current = false
      setPlaying(false)
    }
  }, [])

  const handleSpeed = useCallback((next: SpeedOption) => {
    speedRef.current = next
    setSpeed(next)
  }, [])

  const handleOpenReport = useCallback(() => {
    if (!sims || computing) return
    playingRef.current = false
    setPlaying(false)
    setReportOpen(true)
  }, [sims, computing])

  // Keyboard shortcuts (ignored while typing in controls).
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        if (playingRef.current) setPlaying(false)
        else {
          if (timeRef.current >= durationRef.current - 1e-6) {
            timeRef.current = 0
            setCurrentTime(0)
          }
          setPlaying(true)
        }
      } else if (event.key === 'r' || event.key === 'R') {
        timeRef.current = 0
        setCurrentTime(0)
        setPlaying(true)
      } else if (event.key === '1') {
        setStageMode('compare')
      } else if (event.key === '2') {
        setStageMode('single')
      } else if (event.key === '3') {
        setStageMode('dual')
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  const effectiveDt = sims ? Math.max(sims.single.dt, sims.dual.dt) : globalCfg.dt
  const sampleCount = sims ? Math.max(sims.single.sampleCount, sims.dual.sampleCount) : 0
  const capped = sims ? sims.single.meta.capped || sims.dual.meta.capped : false

  return (
    <div className="app">
      <div className="bg-aurora aurora-a" aria-hidden="true" />
      <div className="bg-aurora aurora-b" aria-hidden="true" />
      <div className="bg-grid" aria-hidden="true" />

      <Header
        computing={computing}
        canOpenReport={Boolean(sims) && !computing}
        onOpenGuide={() => setGuideOpen(true)}
        onOpenReport={handleOpenReport}
        onOpenFigures={() => setFigureOpen(true)}
      />

      <div className="workspace">
        <ControlPanel
          global={globalCfg}
          single={singleCfg}
          dual={dualCfg}
          sampleCount={sampleCount}
          effectiveDt={effectiveDt}
          capped={capped}
          buildMs={sims?.buildMs ?? null}
          computing={computing}
          onGlobalChange={handleGlobalChange}
          onSingleChange={handleSingleChange}
          onDualChange={handleDualChange}
          onReset={handleReset}
        />

        <Stage
          single={sims?.single ?? null}
          dual={sims?.dual ?? null}
          duration={dataDuration}
          currentTime={currentTime}
          timeRef={timeRef}
          playing={playing}
          speed={speed}
          stageMode={stageMode}
          view={view}
          layers={layers}
          sphereBackground={sphereBackground}
          onSphereBackground={setSphereBackground}
          sphereFill={sphereFill}
          onSphereFill={setSphereFill}
          referenceGrid={referenceGrid}
          onReferenceGrid={setReferenceGrid}
          showCurrentVector={showCurrentVector}
          onShowCurrentVector={setShowCurrentVector}
          showCumulativeVector={showCumulativeVector}
          onShowCumulativeVector={setShowCumulativeVector}
          computing={computing}
          buildMs={sims?.buildMs ?? null}
          onPlay={handlePlay}
          onPause={handlePause}
          onReplay={handleReplay}
          onSeek={handleSeek}
          onSpeed={handleSpeed}
          onStageMode={setStageMode}
          onView={setView}
          onLayers={setLayers}
          onLiveStats={handleLiveStats}
        />

        {sims ? (
          <AnalysisPanel
            single={sims.single}
            dual={sims.dual}
            global={globalCfg}
            singleConfig={singleCfg}
            dualConfig={dualCfg}
            currentTime={currentTime}
            duration={dataDuration}
            liveStats={liveStats}
            computing={computing}
            onOpenReport={handleOpenReport}
          />
        ) : (
          <aside className="analysis-panel panel analysis-skeleton" aria-hidden="true">
            <div className="panel-header">
              <div>
                <div className="eyebrow">{t('analysis.panelSub')}</div>
                <h2 className="panel-title">{t('analysis.panelTitle')}</h2>
              </div>
            </div>
            <div className="skeleton-body">
              <div className="skeleton-block tall" />
              <div className="skeleton-block" />
              <div className="skeleton-block" />
              <div className="skeleton-block tall" />
            </div>
          </aside>
        )}
      </div>

      {buildError ? (
        <div className="build-error" title={buildError}>
          <Icon name="alert" size={16} />
          <span>
            {t('buildError.title')} — {t('buildError.detail')}
          </span>
        </div>
      ) : null}

      <footer className="app-footer">
        <span className="footer-left">
          <Icon name="orbit" size={13} />
          {t('footer.builtFor')}
        </span>
        <span className="footer-center">{t('footer.shortcuts')}</span>
        <span className="footer-right">
          RPM / SO(3) · {num(dataDuration, 0)} s · {num(sampleCount, 0)} {t('common.samples')}
        </span>
      </footer>

      <CoordinateModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      {sims ? (
        <FigureLab
          open={figureOpen}
          onClose={() => setFigureOpen(false)}
          single={sims.single}
          dual={sims.dual}
          duration={dataDuration}
        />
      ) : null}

      {sims ? (
        <ExperimentReportModal
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          global={globalCfg}
          singleConfig={singleCfg}
          dualConfig={dualCfg}
          currentSingle={sims.single}
          currentDual={sims.dual}
          currentTime={currentTime}
          liveStats={liveStats}
        />
      ) : null}

      {toast ? (
        <div className={`toast ${toast.tone}`} role="status" aria-live="polite">
          <Icon name={toast.tone === 'error' ? 'alert' : 'check'} size={15} />
          <span>{toast.text}</span>
        </div>
      ) : null}
    </div>
  )
}
