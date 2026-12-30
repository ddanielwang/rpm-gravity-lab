import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { SVGRenderer } from 'three/addons/renderers/SVGRenderer.js'
import {
  computeDwellStats,
  indexAtTime,
  residualVectorAtTime,
  type DwellStats,
  type SimulationData,
} from '../physics/simulation'
import { clamp, physicalToThree } from '../physics/math'
import type { LayerState, SphereBackground, SphereFill, ViewPreset } from '../types'

const SPHERE_RADIUS = 1.58
const AXIS_BOX_HALF = SPHERE_RADIUS * 1.2
const MAX_STEPS_PER_UPDATE = 8192
const TEXTURE_INTERVAL_MS = 32
const STATS_INTERVAL_MS = 160
const MIN_PATH_VERTICES = 9000
const PATH_VERTICES_PER_TURN = 72
const LUT_SIZE = 1024

const PALETTE: ReadonlyArray<{ at: number; color: readonly [number, number, number] }> = [
  { at: 0.0, color: [255, 226, 150] },
  { at: 0.14, color: [255, 207, 100] },
  { at: 0.32, color: [255, 169, 55] },
  { at: 0.5, color: [244, 111, 30] },
  { at: 0.68, color: [211, 53, 30] },
  { at: 0.84, color: [150, 21, 21] },
  { at: 0.95, color: [100, 10, 10] },
  { at: 1.0, color: [60, 5, 5] },
] as const

function buildLut(): Uint8Array {
  const lut = new Uint8Array(LUT_SIZE * 4)
  for (let i = 0; i < LUT_SIZE; i += 1) {
    const t = i / (LUT_SIZE - 1)
    let lo = PALETTE[0]
    let hi = PALETTE[PALETTE.length - 1]
    for (let s = 0; s < PALETTE.length - 1; s += 1) {
      if (t >= PALETTE[s].at && t <= PALETTE[s + 1].at) {
        lo = PALETTE[s]
        hi = PALETTE[s + 1]
        break
      }
    }
    const span = Math.max(1e-6, hi.at - lo.at)
    const f = clamp((t - lo.at) / span, 0, 1)
    const r = Math.round(lo.color[0] + (hi.color[0] - lo.color[0]) * f)
    const g = Math.round(lo.color[1] + (hi.color[1] - lo.color[1]) * f)
    const b = Math.round(lo.color[2] + (hi.color[2] - lo.color[2]) * f)
    const alpha = i === 0 ? 0 : Math.round(255 * clamp(0.24 + 0.76 * t, 0, 1))
    const off = i * 4
    lut[off] = r
    lut[off + 1] = g
    lut[off + 2] = b
    lut[off + 3] = alpha
  }
  return lut
}

const HEAT_LUT = buildLut()

const VIEW_DIRECTIONS: Record<ViewPreset, [number, number, number]> = {
  oblique: [3.75, 2.45, 4.25],
  front: [1.6, 0.55, 5.2],
  side: [5.2, 0.55, 1.6],
  north: [0.16, 1, 0.16],
  south: [0.16, -1, 0.16],
}

function createUvSphere(radius: number, widthSegments = 96, heightSegments = 64) {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let iy = 0; iy <= heightSegments; iy += 1) {
    const v = iy / heightSegments
    const theta = v * Math.PI
    const sinTheta = Math.sin(theta)
    const cosTheta = Math.cos(theta)
    for (let ix = 0; ix <= widthSegments; ix += 1) {
      const u = ix / widthSegments
      const phi = u * Math.PI * 2 - Math.PI
      const px = sinTheta * Math.cos(phi)
      const py = sinTheta * Math.sin(phi)
      const pz = cosTheta
      const [tx, ty, tz] = physicalToThree([px, py, pz])
      positions.push(tx * radius, ty * radius, tz * radius)
      normals.push(tx, ty, tz)
      uvs.push(u, v)
    }
  }

  for (let iy = 0; iy < heightSegments; iy += 1) {
    for (let ix = 0; ix < widthSegments; ix += 1) {
      const a = iy * (widthSegments + 1) + ix
      const b = a + widthSegments + 1
      const c = a + 1
      const d = b + 1
      indices.push(a, b, d, a, d, c)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

function createLatLongGrid(): THREE.LineSegments {
  const positions: number[] = []
  const radius = SPHERE_RADIUS * 1.006
  const latSegments = 72
  const lats = [-60, -30, 0, 30, 60]
  for (const lat of lats) {
    const theta = ((90 - lat) * Math.PI) / 180
    const st = Math.sin(theta)
    const ct = Math.cos(theta)
    for (let i = 0; i < latSegments; i += 1) {
      const p1 = (i / latSegments) * Math.PI * 2 - Math.PI
      const p2 = ((i + 1) / latSegments) * Math.PI * 2 - Math.PI
      for (const phi of [p1, p2]) {
        const [x, y, z] = physicalToThree([
          st * Math.cos(phi),
          st * Math.sin(phi),
          ct,
        ])
        positions.push(x * radius, y * radius, z * radius)
      }
    }
  }
  const meridians = 12
  const merSegments = 48
  for (let m = 0; m < meridians; m += 1) {
    const phi = (m / meridians) * Math.PI * 2 - Math.PI
    for (let i = 0; i < merSegments; i += 1) {
      const t1 = (i / merSegments) * Math.PI
      const t2 = ((i + 1) / merSegments) * Math.PI
      for (const theta of [t1, t2]) {
        const [x, y, z] = physicalToThree([
          Math.sin(theta) * Math.cos(phi),
          Math.sin(theta) * Math.sin(phi),
          Math.cos(theta),
        ])
        positions.push(x * radius, y * radius, z * radius)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({
      color: 0x8e8e93,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  )
}

function createEquator() {
  const points: THREE.Vector3[] = []
  const radius = SPHERE_RADIUS * 1.006
  for (let i = 0; i <= 160; i += 1) {
    const phi = (i / 160) * Math.PI * 2
    const [x, y, z] = physicalToThree([Math.cos(phi), Math.sin(phi), 0])
    points.push(new THREE.Vector3(x * radius, y * radius, z * radius))
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  return new THREE.LineLoop(
    geometry,
    new THREE.LineBasicMaterial({
      color: 0x8e8e93,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  )
}

function openBoxEdgePositions(
  half: number,
  frontX: number,
  frontY: number,
  frontZ: number,
): number[] {
  const positions: number[] = []
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      if (!(a === frontY && b === frontZ)) {
        positions.push(-half, a * half, b * half, half, a * half, b * half)
      }
      if (!(a === frontX && b === frontZ)) {
        positions.push(a * half, -half, b * half, a * half, half, b * half)
      }
      if (!(a === frontX && b === frontY)) {
        positions.push(a * half, b * half, -half, a * half, b * half, half)
      }
    }
  }
  return positions
}

function createAxisBox(): THREE.Group {
  const group = new THREE.Group()
  const half = AXIS_BOX_HALF
  const span = half * 2
  const divisions = 4
  const paneMaterial = new THREE.MeshBasicMaterial({
    color: 0xf5f5f7,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  })
  const paneGeometry = new THREE.PlaneGeometry(span, span)
  const xPane = new THREE.Mesh(paneGeometry, paneMaterial)
  xPane.rotation.y = Math.PI / 2
  xPane.position.set(-half, 0, 0)
  const yPane = new THREE.Mesh(paneGeometry, paneMaterial)
  yPane.rotation.x = Math.PI / 2
  yPane.position.set(0, -half, 0)
  const zPane = new THREE.Mesh(paneGeometry, paneMaterial)
  zPane.position.set(0, 0, -half)
  group.add(xPane, yPane, zPane)

  const gridPositions: number[] = []
  const step = span / divisions
  for (let i = 0; i <= divisions; i += 1) {
    const coord = -half + i * step
    gridPositions.push(-half, coord, -half, -half, coord, half)
    gridPositions.push(-half, -half, coord, -half, half, coord)
    gridPositions.push(-half, coord, -half, half, coord, -half)
    gridPositions.push(coord, -half, -half, coord, -half, half)
    gridPositions.push(coord, -half, -half, coord, half, -half)
    gridPositions.push(-half, -half, coord, half, -half, coord)
  }
  const gridGeometry = new THREE.BufferGeometry()
  gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3))
  group.add(new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({
    color: 0xc7c7cc,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  })))

  const edgeGeometry = new THREE.BufferGeometry()
  edgeGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(openBoxEdgePositions(half, 1, 1, 1), 3),
  )
  const edges = new THREE.LineSegments(edgeGeometry, new THREE.LineBasicMaterial({
    color: 0xb8b8bd, transparent: true, opacity: 0.5, depthWrite: false,
  }))
  group.add(edges)

  const addEdgeLabel = (
    text: string,
    position: THREE.Vector3,
    textDirection: THREE.Vector3,
    upDirection: THREE.Vector3,
  ) => {
    const mesh = makeTextPlane(text, '#66666b')
    const normal = textDirection.clone().cross(upDirection).normalize()
    mesh.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(textDirection, upDirection, normal),
    )
    mesh.position.copy(position)
    group.add(mesh)
  }
  // Three connected outer edges of the open-front box: vertical left,
  // lower-left and lower-right. Labels are planes aligned to those edges.
  addEdgeLabel(
    'Z-axis',
    new THREE.Vector3(-half + 0.012, 0, half - 0.28),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
  )
  addEdgeLabel(
    'Y-axis',
    new THREE.Vector3(-0.35, -half + 0.012, half - 0.28),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 0, -1),
  )
  addEdgeLabel(
    'X-axis',
    new THREE.Vector3(half - 0.28, -half + 0.012, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(1, 0, 0),
  )
  return group
}

function makeTextSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 128, 128)
  ctx.font = '600 54px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(text, 64, 68)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    opacity: 0.8,
  })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(0.28, 0.28, 1)
  sprite.userData.svgLabel = text
  sprite.userData.svgLabelColor = color
  return sprite
}

function makeTextPlane(text: string, color: string, width = 0.94, height = 0.22): THREE.Mesh {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 512, 128)
  ctx.font = '600 62px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(text, 256, 67)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    opacity: 0.9,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
  mesh.renderOrder = 10
  mesh.userData.svgLabel = text
  mesh.userData.svgLabelColor = color
  mesh.userData.svgLabelWidth = width
  mesh.userData.svgLabelHeight = height
  return mesh
}

function makeGlowTexture(color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, color)
  gradient.addColorStop(0.18, color)
  gradient.addColorStop(0.42, color.replace('1)', '0.45)'))
  gradient.addColorStop(1, color.replace('1)', '0)'))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function createAxes(): THREE.Group {
  const group = new THREE.Group()
  const axisLength = SPHERE_RADIUS * 1.25
  const specs: Array<{ dir: [number, number, number]; color: number; label: string; labelColor: string }> = [
    { dir: [1, 0, 0], color: 0xc00000, label: 'X', labelColor: '#c00000' },
    { dir: [0, 1, 0], color: 0x0b6b2a, label: 'Y', labelColor: '#0b6b2a' },
    { dir: [0, 0, 1], color: 0x0055b3, label: 'Z', labelColor: '#0055b3' },
  ]
  for (const spec of specs) {
    const positive = physicalToThree(spec.dir)
    const negative = positive.map((v) => -v) as [number, number, number]
    const lineGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(negative[0] * axisLength, negative[1] * axisLength, negative[2] * axisLength),
      new THREE.Vector3(positive[0] * axisLength, positive[1] * axisLength, positive[2] * axisLength),
    ])
    const material = new THREE.LineBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
    group.add(new THREE.Line(lineGeometry, material))
    const sprite = makeTextSprite(spec.label, spec.labelColor)
    sprite.position.set(
      positive[0] * (axisLength + 0.16),
      positive[1] * (axisLength + 0.16),
      positive[2] * (axisLength + 0.16),
    )
    group.add(sprite)
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 10, 10),
      new THREE.MeshBasicMaterial({ color: spec.color, transparent: true, opacity: 0.75 }),
    )
    dot.position.set(
      positive[0] * (axisLength + 0.02),
      positive[1] * (axisLength + 0.02),
      positive[2] * (axisLength + 0.02),
    )
    group.add(dot)
  }
  return group
}

function createArrow(accent: number) {
  const group = new THREE.Group()
  const material = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    depthTest: false,
  })
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 1, 8), material)
  shaft.position.y = 0.5
  const glow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.019, 0.019, 1, 8),
    new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  const glowMesh = glow
  glowMesh.position.y = 0.5
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 14), material)
  cone.position.y = 0.98
  shaft.renderOrder = 8
  glow.renderOrder = 7
  cone.renderOrder = 8
  group.add(shaft, glow, cone)
  return { group, shaft, glow, cone }
}

function pathVertexBudget(sim: SimulationData): number {
  const turns = Math.max(
    sim.meta.finalTurns ?? 0,
    sim.meta.outerTurns ?? 0,
    sim.meta.innerTurns ?? 0,
  )
  const adaptive = Math.ceil(turns * PATH_VERTICES_PER_TURN)
  return Math.min(sim.sampleCount, Math.max(MIN_PATH_VERTICES, adaptive))
}

export class RpmScene {
  private container: HTMLElement
  private timeSource: () => number
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private accent: number
  private accentCss: string
  private heatMesh: THREE.Mesh
  private heatTexture: THREE.DataTexture
  private heatPixels: Uint8Array
  private heatGrid: Float32Array
  private heatNormMax = 1
  private pathLine: Line2
  private pathMaterial: LineMaterial
  private marker: THREE.Mesh
  private markerGlow: THREE.Sprite
  private baseMaterial: THREE.MeshBasicMaterial
  private background: SphereBackground = 'white'
  private arrow: ReturnType<typeof createArrow>
  private arrowGroup: THREE.Group
  private sceneGroup: THREE.Group
  private sim: SimulationData | null = null
  private appliedIndex = -1
  private targetIndex = -1
  private pathStride = 1
  private pathVertexCount = 0
  private currentStats: DwellStats = { coverage: 0, maxDwell: 0, peakMean: 0 }
  private lastTextureAt = 0
  private lastStatsAt = 0
  private heatDirty = true
  private textureSize = { w: 0, h: 0 }
  private raf = 0
  private resizeObserver: ResizeObserver
  private viewTarget: THREE.Vector3 | null = null
  private viewDirection = new THREE.Vector3(...VIEW_DIRECTIONS.oblique).normalize()
  private lastAutoDistance = 0
  private layers: LayerState = { heat: true, path: true, vector: true }
  private baseMesh!: THREE.Mesh
  private referenceGridGroup!: THREE.Group
  private sphereFill: SphereFill = 'white'
  private referenceGrid = true
  private showCurrentVector = true
  private showCumulativeVector = true
  private currentVector!: ReturnType<typeof createArrow>
  private cumulativeVector!: ReturnType<typeof createArrow>
  private currentVectorLabel!: THREE.Sprite
  private cumulativeVectorLabel!: THREE.Sprite
  private width = 1
  private height = 1
  private disposed = false
  private onInteraction = () => {
    this.viewTarget = null
  }

  constructor(container: HTMLElement, accent: number, timeSource: () => number) {
    this.container = container
    this.timeSource = timeSource
    this.accent = accent
    this.accentCss = `#${accent.toString(16).padStart(6, '0')}`

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.className = 'rpm-canvas'
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120)
    this.camera.position.copy(this.viewDirection).multiplyScalar(9)
    this.camera.lookAt(0, 0, 0)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enablePan = false
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.075
    this.controls.rotateSpeed = 0.72
    this.controls.zoomSpeed = 0.82
    this.controls.minDistance = 4.2
    this.controls.maxDistance = 16
    this.controls.target.set(0, 0, 0)
    this.controls.addEventListener('start', this.onInteraction)

    this.scene.add(new THREE.AmbientLight(0x9bb6c4, 0.72))
    const key = new THREE.DirectionalLight(0xffdfb3, 2.1)
    key.position.set(4.2, 6.5, 3.4)
    this.scene.add(key)
    const rim = new THREE.DirectionalLight(0x45aab0, 1.35)
    rim.position.set(-5, -2.5, -4)
    this.scene.add(rim)
    const fill = new THREE.DirectionalLight(0x7b9cba, 0.55)
    fill.position.set(0, 2, -5)
    this.scene.add(fill)

    this.sceneGroup = new THREE.Group()
    this.scene.add(this.sceneGroup)

    const baseGeometry = createUvSphere(SPHERE_RADIUS)
    this.baseMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff })
    this.baseMesh = new THREE.Mesh(baseGeometry, this.baseMaterial)
    this.sceneGroup.add(this.baseMesh)
    this.referenceGridGroup = new THREE.Group()
    this.referenceGridGroup.add(createLatLongGrid())
    this.referenceGridGroup.add(createEquator())
    this.sceneGroup.add(this.referenceGridGroup)
    this.sceneGroup.add(createAxisBox())

    this.currentVector = createArrow(0x0071e3)
    this.currentVector.group.visible = false
    this.cumulativeVector = createArrow(0x7c3aed)
    this.cumulativeVector.group.visible = false
    this.currentVectorLabel = makeTextSprite('g', '#0071e3')
    this.cumulativeVectorLabel = makeTextSprite('⟨g⟩', '#7c3aed')
    for (const sprite of [this.currentVectorLabel, this.cumulativeVectorLabel]) {
      sprite.scale.set(0.19, 0.19, 1)
      sprite.visible = false
      this.sceneGroup.add(sprite)
    }
    this.sceneGroup.add(this.currentVector.group, this.cumulativeVector.group)

    const heatGeometry = createUvSphere(SPHERE_RADIUS * 1.004)
    this.heatPixels = new Uint8Array(4 * 4)
    this.heatGrid = new Float32Array(4)
    this.heatTexture = new THREE.DataTexture(this.heatPixels, 2, 2, THREE.RGBAFormat)
    this.heatTexture.colorSpace = THREE.SRGBColorSpace
    this.heatTexture.magFilter = THREE.LinearFilter
    this.heatTexture.minFilter = THREE.LinearFilter
    this.heatTexture.wrapS = THREE.RepeatWrapping
    this.heatTexture.wrapT = THREE.ClampToEdgeWrapping
    this.heatTexture.generateMipmaps = false
    this.heatTexture.needsUpdate = true
    this.heatMesh = new THREE.Mesh(
      heatGeometry,
      new THREE.MeshBasicMaterial({
        map: this.heatTexture,
        transparent: true,
        opacity: 0.97,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    )
    this.heatMesh.renderOrder = 2
    this.sceneGroup.add(this.heatMesh)

    this.marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 18, 18),
      new THREE.MeshBasicMaterial({ color: this.accent }),
    )
    this.marker.renderOrder = 4
    this.sceneGroup.add(this.marker)

    const glowTexture = makeGlowTexture(this.hexToRgba(this.accentCss, 1))
    this.markerGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.9,
      }),
    )
    this.markerGlow.scale.set(0.36, 0.36, 1)
    this.markerGlow.renderOrder = 5
    this.sceneGroup.add(this.markerGlow)

    this.arrow = createArrow(this.accent)
    this.arrowGroup = this.arrow.group
    this.arrowGroup.visible = false
    this.sceneGroup.add(this.arrowGroup)

    const origin = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x6e6e73, transparent: true, opacity: 0.7 }),
    )
    this.sceneGroup.add(origin)

    this.pathMaterial = new LineMaterial({
      color: 0xff3b30,
      linewidth: 1.25,
      transparent: true,
      opacity: 0.9,
      depthWrite: true,
      worldUnits: false,
    })
    this.pathMaterial.resolution.set(400, 500)
    this.pathLine = new Line2(new LineGeometry(), this.pathMaterial)
    this.pathLine.frustumCulled = false
    this.pathLine.renderOrder = 3
    this.sceneGroup.add(this.pathLine)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.resize()
    this.lastAutoDistance = this.framingDistance()
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost)

    this.lastStatsAt = 0
    this.lastTextureAt = 0
    this.raf = requestAnimationFrame(this.loop)
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault()
  }

  private hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '')
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    return `rgba(${r},${g},${b},${alpha})`
  }

  private resize() {
    if (this.disposed) return
    const rect = this.container.getBoundingClientRect()
    const width = Math.max(1, Math.round(rect.width))
    const height = Math.max(1, Math.round(rect.height))
    this.width = width
    this.height = height
    this.renderer.setSize(width, height, true)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.pathMaterial.resolution.set(width, height)
    this.applyAutoFraming()
    if (width > 2 && height > 2) {
      this.renderer.render(this.scene, this.camera)
    }
  }

  setSimulation(sim: SimulationData) {
    this.sim = sim
    this.heatNormMax = Math.max(1e-9, sim.finalStats.maxDwell)
    this.textureSize = { w: sim.kernel.w, h: sim.kernel.h }
    this.heatGrid = new Float32Array(sim.kernel.w * sim.kernel.h)
    this.heatPixels = new Uint8Array(sim.kernel.w * sim.kernel.h * 4)
    this.heatTexture.dispose()
    this.heatTexture = new THREE.DataTexture(
      this.heatPixels,
      sim.kernel.w,
      sim.kernel.h,
      THREE.RGBAFormat,
    )
    this.heatTexture.colorSpace = THREE.SRGBColorSpace
    this.heatTexture.magFilter = THREE.LinearFilter
    this.heatTexture.minFilter = THREE.LinearFilter
    this.heatTexture.wrapS = THREE.RepeatWrapping
    this.heatTexture.wrapT = THREE.ClampToEdgeWrapping
    this.heatTexture.generateMipmaps = false
    this.heatTexture.needsUpdate = true
    const material = this.heatMesh.material as THREE.MeshBasicMaterial
    material.map = this.heatTexture
    material.needsUpdate = true

    const stride = Math.max(1, Math.ceil(sim.sampleCount / pathVertexBudget(sim)))
    const indices: number[] = []
    for (let i = 0; i < sim.sampleCount; i += stride) indices.push(i)
    if (indices[indices.length - 1] !== sim.sampleCount - 1) indices.push(sim.sampleCount - 1)
    const mapped = new Float32Array(indices.length * 3)
    for (let k = 0; k < indices.length; k += 1) {
      const i = indices[k]
      const off = i * 3
      const out = k * 3
      const [x, y, z] = physicalToThree([
        sim.positions[off],
        sim.positions[off + 1],
        sim.positions[off + 2],
      ])
      mapped[out] = x * SPHERE_RADIUS * 1.012
      mapped[out + 1] = y * SPHERE_RADIUS * 1.012
      mapped[out + 2] = z * SPHERE_RADIUS * 1.012
    }
    this.pathStride = stride
    this.pathVertexCount = indices.length
    const geometry = new LineGeometry()
    geometry.setPositions(mapped)
    geometry.instanceCount = 0
    this.pathLine.geometry.dispose()
    this.pathLine.geometry = geometry
    this.pathLine.visible = this.layers.path
    this.appliedIndex = -1
    this.targetIndex = -1
    this.currentStats = { coverage: 0, maxDwell: 0, peakMean: 0 }
    this.heatDirty = true
    this.lastTextureAt = 0
    this.lastStatsAt = 0
    this.marker.visible = false
    this.markerGlow.visible = false
    this.arrowGroup.visible = false
    this.updateFromTime(this.timeSource(), true)
  }

  setBackground(background: SphereBackground) {
    this.background = background === 'transparent' ? 'transparent' : 'white'
    this.renderer.setClearColor(0xffffff, this.background === 'white' ? 1 : 0)
  }

  setSphereFill(fill: SphereFill) {
    this.sphereFill = fill === 'transparent' ? 'transparent' : 'white'
    this.baseMesh.visible = this.sphereFill === 'white'
    this.updateVectors()
  }

  setReferenceGrid(show: boolean) {
    this.referenceGrid = Boolean(show)
    this.referenceGridGroup.visible = this.referenceGrid
  }

  setVectorOptions(current: boolean, cumulative: boolean) {
    this.showCurrentVector = Boolean(current)
    this.showCumulativeVector = Boolean(cumulative)
    this.updateVectors()
  }

  setLayers(layers: LayerState) {
    this.layers = layers
    this.heatMesh.visible = layers.heat
    this.pathLine.visible = layers.path
    this.marker.visible = false
    this.markerGlow.visible = false
    this.arrowGroup.visible = false
  }

  setView(view: ViewPreset) {
    this.viewDirection.set(...VIEW_DIRECTIONS[view]).normalize()
    const distance = this.framingDistance()
    this.lastAutoDistance = distance
    this.viewTarget = this.viewDirection.clone().multiplyScalar(distance)
  }

  private framingDistance(): number {
    const aspect = Math.max(0.25, this.width / Math.max(1, this.height))
    const halfFov = Math.tan((this.camera.fov * Math.PI) / 360)
    const framingHalf = AXIS_BOX_HALF * 1.15
    const vertical = framingHalf / (halfFov * 0.82)
    const horizontal = framingHalf / (halfFov * aspect * 0.8)
    return clamp(Math.max(vertical, horizontal), 4.6, 15.5)
  }

  private applyAutoFraming() {
    const current = this.camera.position.length()
    const distance = this.framingDistance()
    const shouldFit =
      this.lastAutoDistance === 0 ||
      Math.abs(current - this.lastAutoDistance) < 0.45 ||
      current < distance * 0.82
    if (!shouldFit) return
    const direction = current > 1e-6
      ? this.camera.position.clone().normalize()
      : this.viewDirection.clone()
    this.camera.position.copy(direction.multiplyScalar(distance))
    this.lastAutoDistance = distance
  }

  getStats(): DwellStats {
    return this.currentStats
  }

  /**
   * Render the current scene at a publication-scale square resolution.
   * The DOM canvas is restored immediately, leaving the live view untouched.
   */
  capturePng(size = 2400, startS?: number, endS?: number): string | null {
    if (this.disposed || !this.sim) return null
    const target = Math.max(256, Math.round(size))
    const previousSize = this.renderer.getSize(new THREE.Vector2())
    const previousPixelRatio = this.renderer.getPixelRatio()
    const previousAspect = this.camera.aspect
    const previousResolution = this.pathMaterial.resolution.clone()
    const previousLinewidth = this.pathMaterial.linewidth
    const previousOpacity = this.pathMaterial.opacity
    const previousPathVisible = this.pathLine.visible
    const previousClear = new THREE.Color()
    this.renderer.getClearColor(previousClear)
    const previousClearAlpha = this.renderer.getClearAlpha()

    this.updateFromTime(this.timeSource(), true)
    let rangeLine: Line2 | null = null
    if (startS !== undefined && endS !== undefined && endS > startS) {
      const sim = this.sim
      const first = indexAtTime(sim, Math.max(0, startS))
      const last = indexAtTime(sim, Math.min(sim.duration, endS))
      if (last > first) {
        const stride = Math.max(1, Math.ceil((last - first + 1) / pathVertexBudget(sim)))
        const indices: number[] = []
        for (let i = first; i <= last; i += stride) indices.push(i)
        if (indices[indices.length - 1] !== last) indices.push(last)
        const mapped = new Float32Array(indices.length * 3)
        for (let k = 0; k < indices.length; k += 1) {
          const off = indices[k] * 3
          const out = k * 3
          const [x, y, z] = physicalToThree([
            sim.positions[off],
            sim.positions[off + 1],
            sim.positions[off + 2],
          ])
          mapped[out] = x * SPHERE_RADIUS * 1.012
          mapped[out + 1] = y * SPHERE_RADIUS * 1.012
          mapped[out + 2] = z * SPHERE_RADIUS * 1.012
        }
        const geometry = new LineGeometry()
        geometry.setPositions(mapped)
        rangeLine = new Line2(geometry, this.pathMaterial)
        rangeLine.renderOrder = 3
        this.pathLine.visible = false
        this.sceneGroup.add(rangeLine)
      }
    }
    // A publication image needs the trajectory to remain legible at 2400 px;
    // the on-screen dual line is intentionally faint at display resolution.
    this.pathMaterial.linewidth = 2.6
    this.pathMaterial.opacity = 0.95
    this.renderer.setClearColor(0xffffff, this.background === 'white' ? 1 : 0)
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(target, target, false)
    this.camera.aspect = 1
    this.camera.updateProjectionMatrix()
    this.pathMaterial.resolution.set(target, target)
    this.renderer.render(this.scene, this.camera)
    const dataUrl = this.renderer.domElement.toDataURL('image/png')

    if (rangeLine) {
      this.sceneGroup.remove(rangeLine)
      rangeLine.geometry.dispose()
    }
    this.pathLine.visible = previousPathVisible
    this.renderer.setPixelRatio(previousPixelRatio)
    this.renderer.setSize(previousSize.x, previousSize.y, true)
    this.camera.aspect = previousAspect
    this.camera.updateProjectionMatrix()
    this.pathMaterial.resolution.copy(previousResolution)
    this.pathMaterial.linewidth = previousLinewidth
    this.pathMaterial.opacity = previousOpacity
    this.renderer.setClearColor(previousClear, previousClearAlpha)
    this.renderer.render(this.scene, this.camera)
    return dataUrl
  }

  captureSvg(size = 2400): string | null {
    if (this.disposed || !this.sim) return null
    const target = Math.max(256, Math.round(size))
    const previousAspect = this.camera.aspect
    this.updateFromTime(this.timeSource(), true)
    this.camera.aspect = 1
    this.camera.updateProjectionMatrix()
    this.scene.updateMatrixWorld(true)
    this.camera.updateMatrixWorld(true)

    const ns = 'http://www.w3.org/2000/svg'
    const renderer = new SVGRenderer()
    renderer.setSize(target, target)
    renderer.setQuality('high')
    renderer.setClearColor(new THREE.Color('#ffffff'), 1)

    const hidden: Array<{ object: THREE.Object3D; visible: boolean }> = []
    const hide = (object: THREE.Object3D | null | undefined) => {
      if (!object) return
      hidden.push({ object, visible: object.visible })
      object.visible = false
    }
    const labels: THREE.Object3D[] = []
    this.sceneGroup.traverse((object) => {
      if (object.userData?.svgLabel) labels.push(object)
      if (object === this.pathLine || object === this.heatMesh || object === this.marker || object === this.markerGlow) {
        hide(object)
      }
    })
    for (const label of labels) hide(label)

    renderer.render(this.scene, this.camera)
    const svg = renderer.domElement
    svg.removeAttribute('style')
    svg.setAttribute('xmlns', ns)
    if (this.background === 'white') {
      const background = document.createElementNS(ns, 'rect')
      background.setAttribute('x', String(-target / 2))
      background.setAttribute('y', String(-target / 2))
      background.setAttribute('width', String(target))
      background.setAttribute('height', String(target))
      background.setAttribute('fill', '#ffffff')
      svg.insertBefore(background, svg.firstChild)
    }

    const project = (vector: THREE.Vector3) => {
      const point = vector.clone().project(this.camera)
      return { x: point.x * target / 2, y: -point.y * target / 2 }
    }
    const labelGroup = document.createElementNS(ns, 'g')
    for (const label of labels) {
      if (!label.userData?.svgLabel) continue
      const wasVisible = hidden.find((item) => item.object === label)?.visible
      if (!wasVisible) continue
      const center = new THREE.Vector3()
      label.getWorldPosition(center)
      const middle = project(center)
      let angle = 0
      let heightPx = 16
      if ((label as THREE.Sprite).isSprite) {
        const height = (label as THREE.Sprite).scale.y
        const top = project(center.clone().add(new THREE.Vector3(0, height / 2, 0)))
        const bottom = project(center.clone().add(new THREE.Vector3(0, -height / 2, 0)))
        heightPx = Math.hypot(top.x - bottom.x, top.y - bottom.y)
      } else {
        const mesh = label as THREE.Mesh
        const width = label.userData.svgLabelWidth || 0.94
        const height = label.userData.svgLabelHeight || 0.22
        const quaternion = new THREE.Quaternion()
        label.getWorldQuaternion(quaternion)
        const xDirection = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion).normalize()
        const yDirection = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize()
        const left = project(center.clone().addScaledVector(xDirection, -width / 2))
        const right = project(center.clone().addScaledVector(xDirection, width / 2))
        const top = project(center.clone().addScaledVector(yDirection, height / 2))
        const bottom = project(center.clone().addScaledVector(yDirection, -height / 2))
        angle = Math.atan2(right.y - left.y, right.x - left.x) * 180 / Math.PI
        heightPx = Math.hypot(top.x - bottom.x, top.y - bottom.y)
      }
      const text = document.createElementNS(ns, 'text')
      const fontSize = Math.max(6, heightPx * 0.5)
      text.setAttribute('x', '0')
      text.setAttribute('y', '0')
      text.setAttribute('text-anchor', 'middle')
      text.setAttribute('dominant-baseline', 'central')
      text.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      text.setAttribute('font-size', fontSize.toFixed(2))
      text.setAttribute('font-weight', '600')
      text.setAttribute('fill', label.userData.svgLabelColor || '#66666b')
      text.setAttribute('fill-opacity', '0.9')
      text.setAttribute('transform', `translate(${middle.x.toFixed(2)} ${middle.y.toFixed(2)}) rotate(${angle.toFixed(2)})`)
      text.textContent = label.userData.svgLabel
      labelGroup.appendChild(text)
    }

    // Dwell heat is rendered as projected vector cells so the SVG keeps the
    // same coloured surface layer as the exported PNG without embedding raster.
    if (this.layers.heat && this.sim) {
      const { w, h } = this.sim.kernel
      const pixels = this.heatPixels
      const cameraPosition = new THREE.Vector3()
      this.camera.getWorldPosition(cameraPosition)
      const defs = document.createElementNS(ns, 'defs')
      const filter = document.createElementNS(ns, 'filter')
      filter.setAttribute('id', 'rpm-heat-soft')
      filter.setAttribute('x', '-15%')
      filter.setAttribute('y', '-15%')
      filter.setAttribute('width', '130%')
      filter.setAttribute('height', '130%')
      const blur = document.createElementNS(ns, 'feGaussianBlur')
      blur.setAttribute('stdDeviation', String(target / 420))
      filter.appendChild(blur)
      defs.appendChild(filter)
      svg.appendChild(defs)
      const heatGroup = document.createElementNS(ns, 'g')
      heatGroup.setAttribute('filter', 'url(#rpm-heat-soft)')
      const pointAt = (u: number, v: number) => {
        const theta = v * Math.PI
        const phi = u * Math.PI * 2 - Math.PI
        const [x, y, z] = physicalToThree([
          Math.sin(theta) * Math.cos(phi),
          Math.sin(theta) * Math.sin(phi),
          Math.cos(theta),
        ])
        const radius = SPHERE_RADIUS * 1.004
        return new THREE.Vector3(x * radius, y * radius, z * radius)
      }
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const off = (y * w + x) * 4
          const alpha = pixels[off + 3]
          if (!alpha) continue
          const center = pointAt((x + 0.5) / w, (y + 0.5) / h)
          const normal = center.clone().normalize()
          if (normal.dot(cameraPosition.clone().sub(center)) <= 0) continue
          const corners = [
            pointAt(x / w, y / h),
            pointAt((x + 1) / w, y / h),
            pointAt((x + 1) / w, (y + 1) / h),
            pointAt(x / w, (y + 1) / h),
          ].map(project)
          const d = corners.map((corner, index) => `${index ? 'L' : 'M'}${corner.x.toFixed(1)},${corner.y.toFixed(1)}`).join('') + 'Z'
          const cell = document.createElementNS(ns, 'path')
          cell.setAttribute('d', d)
          cell.setAttribute('fill', `rgb(${pixels[off]},${pixels[off + 1]},${pixels[off + 2]})`)
          cell.setAttribute('fill-opacity', (alpha / 255).toFixed(3))
          heatGroup.appendChild(cell)
        }
      }
      svg.appendChild(heatGroup)
    }

    if (this.layers.path && this.sim && this.targetIndex >= 0) {
      const visibleVertices = Math.min(
        this.pathVertexCount,
        Math.floor(this.targetIndex / this.pathStride) + 1,
      )
      if (visibleVertices >= 2) {
        const stride = Math.max(1, Math.ceil(visibleVertices / 6000))
        const points: string[] = []
        for (let vertex = 0; vertex < visibleVertices; vertex += stride) {
          const index = vertex * this.pathStride
          const off = index * 3
          const [px, py, pz] = physicalToThree([
            this.sim.positions[off],
            this.sim.positions[off + 1],
            this.sim.positions[off + 2],
          ])
          const projected = project(new THREE.Vector3(px * SPHERE_RADIUS * 1.012, py * SPHERE_RADIUS * 1.012, pz * SPHERE_RADIUS * 1.012))
          points.push(`${points.length ? 'L' : 'M'}${projected.x.toFixed(1)},${projected.y.toFixed(1)}`)
        }
        const path = document.createElementNS(ns, 'path')
        path.setAttribute('d', points.join(''))
        path.setAttribute('fill', 'none')
        path.setAttribute('stroke', '#ff3b30')
        path.setAttribute('stroke-width', String(Math.max(1.2, target / 920)))
        path.setAttribute('stroke-linecap', 'round')
        path.setAttribute('stroke-linejoin', 'round')
        path.setAttribute('stroke-opacity', '0.95')
        svg.appendChild(path)
      }
    }

    svg.appendChild(labelGroup)
    const serialized = new XMLSerializer().serializeToString(svg)
    for (const item of hidden) item.object.visible = item.visible
    this.camera.aspect = previousAspect
    this.camera.updateProjectionMatrix()
    this.renderer.render(this.scene, this.camera)
    return `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`
  }

  private findSnapshot(index: number): { grid: Float32Array; index: number } {
    const sim = this.sim!
    for (let i = sim.snapshotIndices.length - 1; i >= 0; i -= 1) {
      if (sim.snapshotIndices[i] <= index) {
        return { grid: sim.heatSnapshots[i], index: sim.snapshotIndices[i] }
      }
    }
    return { grid: new Float32Array(sim.kernel.w * sim.kernel.h), index: -1 }
  }

  private rebuildHeatTo(index: number) {
    const sim = this.sim!
    if (index < 0) {
      this.heatGrid.fill(0)
      this.appliedIndex = -1
      this.heatDirty = true
      return
    }
    const snapshot = this.findSnapshot(index)
    this.heatGrid.set(snapshot.grid)
    this.appliedIndex = snapshot.index
    const end = index
    for (let i = this.appliedIndex + 1; i <= end; i += 1) {
      const off = i * 3
      sim.kernel.deposit(
        this.heatGrid,
        sim.positions[off],
        sim.positions[off + 1],
        sim.positions[off + 2],
        sim.dt,
      )
    }
    this.appliedIndex = end
    this.heatDirty = true
  }

  private applyHeatTo(index: number) {
    if (!this.sim) return
    if (index < this.appliedIndex || index - this.appliedIndex > MAX_STEPS_PER_UPDATE) {
      this.rebuildHeatTo(index)
      return
    }
    if (index === this.appliedIndex) return
    const sim = this.sim
    for (let i = this.appliedIndex + 1; i <= index; i += 1) {
      const off = i * 3
      sim.kernel.deposit(
        this.heatGrid,
        sim.positions[off],
        sim.positions[off + 1],
        sim.positions[off + 2],
        sim.dt,
      )
    }
    this.appliedIndex = index
    this.heatDirty = true
  }

  private updateHeatTexture() {
    if (!this.sim || !this.heatDirty) return
    const { w, h } = this.sim.kernel
    if (this.textureSize.w !== w || this.textureSize.h !== h) return
    const pixels = this.heatPixels
    const heat = this.heatGrid
    const max = this.heatNormMax
    const invMax = 1 / max
    for (let i = 0; i < heat.length; i += 1) {
      const value = heat[i]
      const off = i * 4
      if (value <= 0) {
        pixels[off] = 0
        pixels[off + 1] = 0
        pixels[off + 2] = 0
        pixels[off + 3] = 0
        continue
      }
      const norm = clamp(value * invMax, 0, 1)
      const shaped = Math.pow(norm, 0.42)
      let index = Math.floor(shaped * (LUT_SIZE - 1))
      if (index < 1) index = 1
      const lutOff = index * 4
      pixels[off] = HEAT_LUT[lutOff]
      pixels[off + 1] = HEAT_LUT[lutOff + 1]
      pixels[off + 2] = HEAT_LUT[lutOff + 2]
      pixels[off + 3] = HEAT_LUT[lutOff + 3]
    }
    this.heatTexture.needsUpdate = true
    this.heatDirty = false
    this.lastTextureAt = performance.now()
  }

  private updateFromTime(time: number, force = false) {
    if (!this.sim) return
    const index = indexAtTime(this.sim, time)
    if (index !== this.targetIndex || force) {
      this.targetIndex = index
      this.applyHeatTo(index)
      const visibleVertices = Math.min(
        this.pathVertexCount,
        Math.floor(index / this.pathStride) + 1,
      )
      this.pathLine.geometry.instanceCount = Math.max(0, visibleVertices - 1)
      this.pathLine.visible = this.layers.path
      this.updateMarker(index, time)
      this.updateVectors()
    }
    const now = performance.now()
    if (this.heatDirty && (force || now - this.lastTextureAt >= TEXTURE_INTERVAL_MS)) {
      this.updateHeatTexture()
    }
    if (force || now - this.lastStatsAt >= STATS_INTERVAL_MS) {
      this.currentStats = computeDwellStats(
        this.heatGrid,
        this.sim.kernel.w,
        this.sim.kernel.h,
      )
      this.lastStatsAt = now
    }
  }

  private updateVectors() {
    if (!this.sim) {
      this.currentVector.group.visible = false
      this.cumulativeVector.group.visible = false
      this.currentVectorLabel.visible = false
      this.cumulativeVectorLabel.visible = false
      return
    }
    const time = this.timeSource()
    const index = indexAtTime(this.sim, time)
    const transparent = this.sphereFill === 'transparent'
    const currentVisible = transparent && this.showCurrentVector
    const cumulativeVisible = transparent && this.showCumulativeVector

    const off = index * 3
    const current = physicalToThree([
      this.sim.positions[off],
      this.sim.positions[off + 1],
      this.sim.positions[off + 2],
    ])
    const currentDir = new THREE.Vector3(current[0], current[1], current[2])
    const currentMagnitude = currentDir.length()
    if (currentMagnitude > 1e-9) {
      currentDir.divideScalar(currentMagnitude)
      const currentLength = SPHERE_RADIUS * 1.12
      this.currentVector.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), currentDir)
      this.currentVector.group.scale.setScalar(currentLength)
      this.currentVector.group.visible = currentVisible
      this.currentVectorLabel.position.copy(currentDir.clone().multiplyScalar(currentLength + 0.14))
      this.currentVectorLabel.visible = currentVisible
    } else {
      this.currentVector.group.visible = false
      this.currentVectorLabel.visible = false
    }

    const mean = residualVectorAtTime(this.sim, time)
    const meanThree = physicalToThree(mean)
    const meanDir = new THREE.Vector3(meanThree[0], meanThree[1], meanThree[2])
    const meanMagnitude = meanDir.length()
    if (meanMagnitude > 1e-9) {
      meanDir.divideScalar(meanMagnitude)
      const meanLength = Math.max(0.18, meanMagnitude * SPHERE_RADIUS * 1.18)
      this.cumulativeVector.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), meanDir)
      this.cumulativeVector.group.scale.setScalar(meanLength)
      this.cumulativeVector.group.visible = cumulativeVisible
      this.cumulativeVectorLabel.position.copy(meanDir.clone().multiplyScalar(meanLength + 0.14))
      this.cumulativeVectorLabel.visible = cumulativeVisible
    } else {
      this.cumulativeVector.group.visible = false
      this.cumulativeVectorLabel.visible = false
    }
  }

  private updateMarker(index: number, time: number) {
    if (!this.sim) return
    const off = index * 3
    const [x, y, z] = physicalToThree([
      this.sim.positions[off],
      this.sim.positions[off + 1],
      this.sim.positions[off + 2],
    ])
    const dir = new THREE.Vector3(x, y, z).normalize()
    const position = dir.clone().multiplyScalar(SPHERE_RADIUS * 1.004)
    this.marker.position.copy(position.multiplyScalar(1.008))
    this.markerGlow.position.copy(this.marker.position)
    const pulse = 1 + Math.sin(time * 0.55) * 0.08
    this.markerGlow.scale.set(0.36 * pulse, 0.36 * pulse, 1)
    this.marker.visible = false
    this.markerGlow.visible = false
    this.arrowGroup.visible = false
  }

  private animateCamera() {
    if (!this.viewTarget) return
    this.camera.position.lerp(this.viewTarget, 0.14)
    this.controls.target.lerp(new THREE.Vector3(0, 0, 0), 0.16)
    if (this.camera.position.distanceTo(this.viewTarget) < 0.01) {
      this.camera.position.copy(this.viewTarget)
      this.viewTarget = null
    }
  }

  private loop = () => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    // Hidden sphere cards have zero size; keep their heat/stat state advancing
    // so the shared diagnostics never freeze when one mode is expanded.
    if (this.sim) this.updateFromTime(this.timeSource())
    if (this.width < 2 || this.height < 2) return
    this.animateCamera()
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.resizeObserver.disconnect()
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost)
    this.controls.removeEventListener('start', this.onInteraction)
    this.controls.dispose()
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const material = (object as THREE.Mesh).material
      if (Array.isArray(material)) {
        for (const item of material) item.dispose()
      } else if (material) {
        const maybeMap = material as THREE.MeshBasicMaterial
        if (maybeMap.map) maybeMap.map.dispose()
        material.dispose()
      }
    })
    this.heatTexture.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

