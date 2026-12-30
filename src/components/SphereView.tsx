import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { useI18n } from '../i18n'
import { RpmScene } from '../three/RpmScene'
import { sceneRegistry } from '../three/sceneRegistry'
import {
  residualAtTime,
  turnsAtTime,
  type SimulationData,
} from '../physics/simulation'
import type { LayerState, SphereBackground, SphereFill, ViewPreset } from '../types'
import { Icon } from './Icon'

const ACCENTS = { single: 0xffb35c, dual: 0x5dd8ca } as const

interface SphereViewProps {
  mode: 'single' | 'dual'
  sim: SimulationData
  timeRef: MutableRefObject<number>
  currentTime: number
  view: ViewPreset
  layers: LayerState
  background: SphereBackground
  sphereFill: SphereFill
  referenceGrid: boolean
  showCurrentVector: boolean
  showCumulativeVector: boolean
  sceneRef: MutableRefObject<RpmScene | null>
  hidden?: boolean
}

export function SphereView({
  mode,
  sim,
  timeRef,
  currentTime,
  view,
  layers,
  background,
  sphereFill,
  referenceGrid,
  showCurrentVector,
  showCumulativeVector,
  sceneRef,
  hidden = false,
}: SphereViewProps) {
  const { t, num } = useI18n()
  const mountRef = useRef<HTMLDivElement | null>(null)
  const [error, setError] = useState(false)
  const initialLayers = useRef(layers)
  const initialView = useRef(view)

  useEffect(() => {
    const container = mountRef.current
    if (!container) return
    let scene: RpmScene | null = null
    try {
      scene = new RpmScene(container, ACCENTS[mode], () => timeRef.current)
      scene.setLayers(initialLayers.current)
      scene.setView(initialView.current)
      scene.setBackground(background)
      sceneRef.current = scene
      sceneRegistry[mode] = scene
    } catch (err) {
      console.error('WebGL scene failed', err)
      setError(true)
    }
    return () => {
      if (sceneRef.current === scene) sceneRef.current = null
      if (sceneRegistry[mode] === scene) sceneRegistry[mode] = null
      scene?.dispose()
    }
    // The WebGL context is intentionally created only when the mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  useEffect(() => {
    sceneRef.current?.setSimulation(sim)
  }, [sim, sceneRef])

  useEffect(() => {
    sceneRef.current?.setView(view)
  }, [view, sceneRef])

  useEffect(() => {
    sceneRef.current?.setLayers(layers)
  }, [layers, sceneRef])

  useEffect(() => {
    sceneRef.current?.setBackground(background)
  }, [background, sceneRef])

  useEffect(() => {
    sceneRef.current?.setSphereFill(sphereFill)
  }, [sphereFill, sceneRef])

  useEffect(() => {
    sceneRef.current?.setReferenceGrid(referenceGrid)
  }, [referenceGrid, sceneRef])

  useEffect(() => {
    sceneRef.current?.setVectorOptions(showCurrentVector, showCumulativeVector)
  }, [showCurrentVector, showCumulativeVector, sceneRef])

  const exportGvt = () => {
    const scene = sceneRef.current
    if (!scene) return
    const png = scene.capturePng(2400)
    const svg = scene.captureSvg(2400)
    if (!png || !svg) return
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const download = (url: string, filename: string) => {
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
    }
    download(png, `rpm-gvt-${mode}-${stamp}.png`)
    const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    download(svgUrl, `rpm-gvt-${mode}-${stamp}.svg`)
    window.setTimeout(() => URL.revokeObjectURL(svgUrl), 1000)
  }

  const residual = residualAtTime(sim, currentTime)
  const turns = turnsAtTime(sim, currentTime)
  const maxDwell = sim.finalStats.maxDwell
  const isSingle = mode === 'single'

  return (
    <article
      className={`sphere-card ${mode} ${hidden ? 'is-hidden' : ''}`}
      data-background={background}
      aria-label={isSingle ? t('stage.singleTitle') : t('stage.dualTitle')}
    >
      <div className="sphere-head">
        <div className="sphere-heading">
          <span className="sphere-tag">{isSingle ? t('stage.singleTag') : t('stage.dualTag')}</span>
          <h3>{isSingle ? t('stage.singleTitle') : t('stage.dualTitle')}</h3>
          <p>{isSingle ? t('stage.singleSub') : t('stage.dualSub')}</p>
        </div>
        <div className="sphere-head-actions">
          <div className="sphere-now">
            <span className="sphere-now-label">{t('stage.residualLive')}</span>
            <strong>{num(residual, 3)}</strong>
            <span className="sphere-now-unit">g</span>
          </div>
          <button
            type="button"
            className="sphere-export"
            onClick={exportGvt}
            title={t('stage.exportGvtHint')}
            aria-label={t('stage.exportGvtHint')}
          >
            <Icon name="download" size={12} />
            {t('stage.exportGvt')}
          </button>
        </div>
      </div>

      <div className="sphere-stage">
        <div ref={mountRef} className="three-mount" />
        {error ? (
          <div className="webgl-error">
            <Icon name="alert" size={22} />
            <p>{t('stage.webglError')}</p>
          </div>
        ) : null}

        <div className="sphere-time-readout">
          <span className="readout-kicker">{t('stage.currentTime')}</span>
          <span className="readout-time">{num(currentTime, 2)} s</span>
          <span className="readout-divider" />
          <span className="readout-turns">
            {isSingle
              ? t('stage.turnSingle', { value: num(turns.single, 2) })
              : t('stage.turnDual', {
                  outer: num(turns.outer, 2),
                  inner: num(turns.inner, 2),
                })}
          </span>
        </div>


        <div className="colorbar" title={t('stage.colorbarHint')}>
          <div className="colorbar-head">
            <span>{t('stage.colorbarLabel')}</span>
            <span className="colorbar-unit">s</span>
          </div>
          <div className="colorbar-gradient" />
          <div className="colorbar-ticks">
            <span>0</span>
            <span>{num(maxDwell / 2, 1)}</span>
            <span>{num(maxDwell, 1)}</span>
          </div>
        </div>
      </div>
    </article>
  )
}
