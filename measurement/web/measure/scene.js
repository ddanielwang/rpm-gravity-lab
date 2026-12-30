import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { Line2 } from './vendor/lines/Line2.js';
import { LineGeometry } from './vendor/lines/LineGeometry.js';
import { LineMaterial } from './vendor/lines/LineMaterial.js';
import { SVGRenderer } from './vendor/SVGRenderer.js';

const GRAVITY = 9.80665;
const MAX_SPATIAL_SEGMENTS = 16000;
const MAX_RPM_POINTS = 14000;
const HEATMAP_CAPACITY = 18 * 36;
const SPATIAL_OFFSET = new THREE.Vector3(1.15, -1.7, 1.05);
const SPATIAL_TARGET = new THREE.Vector3(0, 0, 0.12);
const RPM_OFFSET = new THREE.Vector3(2.35, -3.25, 1.95);
const RPM_TARGET = new THREE.Vector3(0, 0, 0);
const RPM_AXIS_HALF = 1.2;

function colorToHex(value) {
  return `#${value.getHexString()}`;
}

function makeTextTexture(text, color, size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.font = '600 70px "SFMono-Regular", Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 16;
  ctx.fillText(text, size / 2, size / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeLabelSprite(text, color, width = 0.15) {
  const material = new THREE.SpriteMaterial({
    map: makeTextTexture(text, color),
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(width, width, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function makePanelLabel(text, color = '#66666b', width = 0.84, height = 0.2) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);
  ctx.font = '600 62px "SFMono-Regular", Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 256, 67);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    opacity: 0.9,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.renderOrder = 10;
  mesh.userData.inspectorLabel = text;
  mesh.userData.inspectorLabelColor = color;
  mesh.userData.inspectorLabelWidth = width;
  mesh.userData.inspectorLabelHeight = height;
  return mesh;
}

function createRpmLatLongGrid() {
  const group = new THREE.Group();
  const radius = 1.006;
  const positions = [];
  const latSegments = 72;
  for (const lat of [-60, -30, 0, 30, 60]) {
    const theta = ((90 - lat) * Math.PI) / 180;
    const st = Math.sin(theta);
    const ct = Math.cos(theta);
    for (let i = 0; i < latSegments; i += 1) {
      const p1 = (i / latSegments) * Math.PI * 2 - Math.PI;
      const p2 = ((i + 1) / latSegments) * Math.PI * 2 - Math.PI;
      for (const phi of [p1, p2]) {
        positions.push(
          st * Math.cos(phi) * radius,
          st * Math.sin(phi) * radius,
          ct * radius,
        );
      }
    }
  }
  const meridians = 12;
  const merSegments = 48;
  for (let m = 0; m < meridians; m += 1) {
    const phi = (m / meridians) * Math.PI * 2 - Math.PI;
    for (let i = 0; i < merSegments; i += 1) {
      const t1 = -Math.PI / 2 + (i / merSegments) * Math.PI;
      const t2 = -Math.PI / 2 + ((i + 1) / merSegments) * Math.PI;
      for (const theta of [t1, t2]) {
        positions.push(
          Math.cos(theta) * Math.cos(phi) * radius,
          Math.cos(theta) * Math.sin(phi) * radius,
          Math.sin(theta) * radius,
        );
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  group.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color: 0x8e8e93,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    toneMapped: false,
  })));

  const equator = [];
  for (let i = 0; i <= 160; i += 1) {
    const phi = (i / 160) * Math.PI * 2;
    equator.push(Math.cos(phi) * radius, Math.sin(phi) * radius, 0);
  }
  const equatorGeometry = new THREE.BufferGeometry();
  equatorGeometry.setAttribute('position', new THREE.Float32BufferAttribute(equator, 3));
  group.add(new THREE.LineLoop(equatorGeometry, new THREE.LineBasicMaterial({
    color: 0x8e8e93,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    toneMapped: false,
  })));
  return group;
}

function rpmBoxEdgePositions(half, frontX, frontY, frontZ) {
  const positions = [];
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      if (!(a === frontY && b === frontZ)) {
        positions.push(-half, a * half, b * half, half, a * half, b * half);
      }
      if (!(a === frontX && b === frontZ)) {
        positions.push(a * half, -half, b * half, a * half, half, b * half);
      }
      if (!(a === frontX && b === frontY)) {
        positions.push(a * half, b * half, -half, a * half, b * half, half);
      }
    }
  }
  return positions;
}

function createRpmAxisBox() {
  const group = new THREE.Group();
  const half = RPM_AXIS_HALF;
  const span = half * 2;
  const divisions = 4;
  const paneMaterial = new THREE.MeshBasicMaterial({
    color: 0xf5f5f7,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const paneGeometry = new THREE.PlaneGeometry(span, span);
  const xPane = new THREE.Mesh(paneGeometry, paneMaterial);
  xPane.rotation.y = Math.PI / 2;
  xPane.position.set(-half, 0, 0);
  const yPane = new THREE.Mesh(paneGeometry, paneMaterial);
  yPane.rotation.x = Math.PI / 2;
  yPane.position.set(0, half, 0);
  const zPane = new THREE.Mesh(paneGeometry, paneMaterial);
  zPane.position.set(0, 0, -half);
  group.add(xPane, yPane, zPane);

  const gridPositions = [];
  const step = span / divisions;
  for (let i = 0; i <= divisions; i += 1) {
    const coord = -half + i * step;
    // Left wall x = -half.
    gridPositions.push(-half, coord, -half, -half, coord, half);
    gridPositions.push(-half, -half, coord, -half, half, coord);
    // Right wall y = +half.
    gridPositions.push(coord, half, -half, coord, half, half);
    gridPositions.push(-half, half, coord, half, half, coord);
    // Floor z = -half.
    gridPositions.push(coord, -half, -half, coord, half, -half);
    gridPositions.push(-half, coord, -half, half, coord, -half);
  }
  const gridGeometry = new THREE.BufferGeometry();
  gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3));
  group.add(new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({
    color: 0xc7c7cc,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  })));

  const edgeGeometry = new THREE.BufferGeometry();
  edgeGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(rpmBoxEdgePositions(half, 1, -1, 1), 3),
  );
  group.add(new THREE.LineSegments(edgeGeometry, new THREE.LineBasicMaterial({
    color: 0xb8b8bd, transparent: true, opacity: 0.5, depthWrite: false,
  })));

  const addEdgeLabel = (text, position, textDirection, upDirection) => {
    const mesh = makePanelLabel(text);
    const normal = textDirection.clone().cross(upDirection).normalize();
    mesh.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(textDirection, upDirection, normal),
    );
    mesh.position.copy(position);
    group.add(mesh);
  };
  addEdgeLabel(
    'Z-axis',
    new THREE.Vector3(-half + 0.012, -half + 0.28, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, -1, 0),
  );
  addEdgeLabel(
    'Y-axis',
    new THREE.Vector3(-0.35, -half + 0.28, -half + 0.012),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
  );
  addEdgeLabel(
    'X-axis',
    new THREE.Vector3(half - 0.28, 0, -half + 0.012),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(-1, 0, 0),
  );
  return group;
}

function makeDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.28, 'rgba(255,255,255,0.96)');
  gradient.addColorStop(0.58, 'rgba(255,255,255,0.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export class ObservatoryScene {
  constructor(container) {
    this.container = container;
    this.engine = 'spatial';
    this.follow = true;
    this.ready = false;
    this.latestFrame = null;
    this.latestQ = [1, 0, 0, 0];
    this.colorCache = new Map();
    this.spatialSegments = 0;
    this.spatialLast = null;
    this.spatialDirty = false;
    this.rpmSegments = 0;
    this.rpmLast = null;
    this.rpmDirty = false;
    this.rpmPoints = [];
    this.rpmTrailBuiltAt = 0;
    this.heatmapCount = 0;
    this.rpmSphereFill = 'white';
    this.rpmReferenceGrid = true;
    this.rpmShowGvt = true;
    this.rpmShowHeatmap = false;
    this.rpmShowCurrent = true;
    this.rpmShowCumulative = true;
    this.rpmImageBackground = 'white';
    this.rpmResidualVector = [0, 0, 0];
    this.inspection = { mode: '3d', single: 'x', dual: 'xy' };

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.02, 300);
    this.camera.up.set(0, 0, 1);
    this.camera.position.copy(SPATIAL_TARGET).add(SPATIAL_OFFSET);
    this.camera.lookAt(SPATIAL_TARGET);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(SPATIAL_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.62;
    this.controls.zoomSpeed = 0.86;
    this.controls.panSpeed = 0.75;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 0.25;
    this.controls.maxDistance = 80;
    this.controls.maxPolarAngle = Math.PI * 0.96;
    this.controls.update();

    // Lighting for the sensor body.  RPM sphere and vector graphics are basic
    // materials and stay readable regardless of lighting.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xf0f0f5, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(2.4, -2.8, 4.2);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xe8f2ff, 1.2);
    fill.position.set(-3.0, 2.4, 1.4);
    this.scene.add(fill);

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);
    this.buildWorldFrame(this.worldGroup);

    this.sensor = this.buildSensor();
    this.scene.add(this.sensor);

    this.spatialTrail = this.buildSpatialTrail();
    this.scene.add(this.spatialTrail.line);

    this.rpm = this.buildRpm();
    this.rpm.heatmap.visible = false;
    this.scene.add(this.rpm.group);

    this.axisGizmo = {
      x: document.getElementById('gizmo-x'),
      y: document.getElementById('gizmo-y'),
      z: document.getElementById('gizmo-z'),
      xLabel: document.getElementById('gizmo-x-label'),
      yLabel: document.getElementById('gizmo-y-label'),
      zLabel: document.getElementById('gizmo-z-label'),
    };

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.contextLost = true;
    });
    this.resize();
    this.applyEngineVisibility();
    this.setInspection('3d', 'x', 'xy');
    this.ready = true;
  }

  buildWorldFrame(group) {
    const grid = new THREE.GridHelper(20, 40, 0xd2d2d7, 0xe8e8ed);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -0.004;
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    grid.material.depthWrite = false;
    group.add(grid);

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0x0071e3,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const radius of [0.5, 1, 2, 4]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.003, radius + 0.003, 96), ringMaterial);
      ring.position.z = 0.002;
      ring.renderOrder = 1;
      group.add(ring);
    }

    const axes = new THREE.AxesHelper(1.45);
    axes.position.z = 0.012;
    axes.material.transparent = true;
    axes.material.opacity = 0.9;
    group.add(axes);

    const origin = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x0071e3 }),
    );
    origin.position.z = 0.014;
    group.add(origin);

    for (const [text, color, position] of [
      ['X', '#ff3b30', new THREE.Vector3(1.63, 0, 0.05)],
      ['Y', '#248a3d', new THREE.Vector3(0, 1.63, 0.05)],
      ['Z', '#0071e3', new THREE.Vector3(0, 0, 1.63)],
    ]) {
      const label = makeLabelSprite(text, color, 0.17);
      label.position.copy(position);
      group.add(label);
    }
  }

  buildSensor() {
    const sensor = new THREE.Group();
    const bodyGeometry = new THREE.BoxGeometry(0.2, 0.11, 0.048);
    const body = new THREE.Mesh(
      bodyGeometry,
      new THREE.MeshStandardMaterial({ color: 0xd2d2d7, metalness: 0.35, roughness: 0.36 }),
    );
    sensor.add(body);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeometry),
      new THREE.LineBasicMaterial({ color: 0x1d1d1f, transparent: true, opacity: 0.88 }),
    );
    sensor.add(edges);
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(0.103, 0.065, 0.007),
      new THREE.MeshStandardMaterial({ color: 0x3a3a3c, metalness: 0.3, roughness: 0.42 }),
    );
    panel.position.set(-0.006, 0, 0.027);
    sensor.add(panel);
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.033, 0.007, 0.003),
      new THREE.MeshBasicMaterial({ color: 0x0071e3, toneMapped: false }),
    );
    strip.position.set(-0.036, 0.021, 0.031);
    sensor.add(strip);
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.008, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff9500, toneMapped: false }),
    );
    led.position.set(0.052, 0.021, 0.031);
    sensor.add(led);
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.023, 0.075, 5),
      new THREE.MeshStandardMaterial({
        color: 0x31a8cf,
        emissive: 0x0b5069,
        emissiveIntensity: 0.65,
        roughness: 0.26,
        metalness: 0.35,
      }),
    );
    nose.rotation.z = -Math.PI / 2;
    nose.position.set(0.138, 0, 0);
    sensor.add(nose);

    this.addLocalAxis(sensor, new THREE.Vector3(1, 0, 0), 0.31, 0xff3b30);
    this.addLocalAxis(sensor, new THREE.Vector3(0, 1, 0), 0.21, 0x248a3d);
    this.addLocalAxis(sensor, new THREE.Vector3(0, 0, 1), 0.16, 0x0071e3);
    return sensor;
  }

  addLocalAxis(parent, direction, length, color) {
    const arrow = new THREE.ArrowHelper(direction, new THREE.Vector3(0, 0, 0), length, color, 0.045, 0.022);
    for (const material of [arrow.line.material, arrow.cone.material]) {
      material.transparent = true;
      material.opacity = 0.9;
      material.depthWrite = false;
    }
    arrow.renderOrder = 6;
    parent.add(arrow);
  }

  buildSpatialTrail() {
    const positions = new Float32Array(MAX_SPATIAL_SEGMENTS * 2 * 3);
    const colors = new Float32Array(MAX_SPATIAL_SEGMENTS * 2 * 3);
    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    const colorAttr = new THREE.BufferAttribute(colors, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    colorAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('color', colorAttr);
    geometry.setDrawRange(0, 0);
    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      toneMapped: false,
    });
    const line = new THREE.LineSegments(geometry, material);
    line.frustumCulled = false;
    line.renderOrder = 3;
    return { line, geometry, posAttr, colorAttr, positions, colors };
  }

  rpmColor(hex) {
    let color = this.colorCache.get(hex);
    if (!color) {
      color = new THREE.Color(hex);
      this.colorCache.set(hex, color);
    }
    return color;
  }

  buildRpm() {
    const group = new THREE.Group();
    group.visible = false;


    group.add(createRpmAxisBox());
    const referenceGrid = createRpmLatLongGrid();
    referenceGrid.renderOrder = 1;
    group.add(referenceGrid);
    const surface = new THREE.Mesh(
      new THREE.SphereGeometry(0.992, 64, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: true, toneMapped: false }),
    );
    surface.renderOrder = 0;
    group.add(surface);
    // Invisible depth-only shell: used only with the transparent wire sphere
    // when the back hemisphere should be hidden.
    const depthShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.994, 64, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, colorWrite: false, depthWrite: true }),
    );
    depthShell.visible = false;
    group.add(depthShell);

    const heatmapGeometry = new THREE.BufferGeometry();
    const heatmapPositions = new Float32Array(HEATMAP_CAPACITY * 3);
    const heatmapColors = new Float32Array(HEATMAP_CAPACITY * 3);
    const heatmapPosAttr = new THREE.BufferAttribute(heatmapPositions, 3);
    const heatmapColorAttr = new THREE.BufferAttribute(heatmapColors, 3);
    heatmapPosAttr.setUsage(THREE.DynamicDrawUsage);
    heatmapColorAttr.setUsage(THREE.DynamicDrawUsage);
    heatmapGeometry.setAttribute('position', heatmapPosAttr);
    heatmapGeometry.setAttribute('color', heatmapColorAttr);
    heatmapGeometry.setDrawRange(0, 0);
    const heatmapMaterial = new THREE.PointsMaterial({
      size: 0.082,
      sizeAttenuation: true,
      map: makeDotTexture(),
      transparent: true,
      opacity: 0.92,
      vertexColors: true,
      depthWrite: false,
      alphaTest: 0.01,
      toneMapped: false,
    });
    const heatmap = new THREE.Points(heatmapGeometry, heatmapMaterial);
    heatmap.frustumCulled = false;
    heatmap.renderOrder = 2;
    group.add(heatmap);

    const trailMaterial = new LineMaterial({
      color: 0xff3b30,
      linewidth: 1.5,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      worldUnits: false,
    });
    const trail = new Line2(new LineGeometry(), trailMaterial);
    trail.frustumCulled = false;
    trail.renderOrder = 3;
    group.add(trail);

    const currentArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, 0),
      1.23,
      0x0071e3,
      0.1,
      0.055,
    );
    currentArrow.line.material.transparent = true;
    currentArrow.line.material.opacity = 0.95;
    currentArrow.cone.material.transparent = true;
    currentArrow.cone.material.opacity = 0.95;
    currentArrow.visible = false;
    currentArrow.renderOrder = 5;
    group.add(currentArrow);
    const currentDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.023, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, toneMapped: false }),
    );
    currentDot.visible = false;
    currentDot.renderOrder = 5;
    group.add(currentDot);

    const residualArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, 0),
      0.25,
      0x7c3aed,
      0.06,
      0.032,
    );
    residualArrow.line.material.transparent = true;
    residualArrow.line.material.opacity = 0.9;
    residualArrow.cone.material.transparent = true;
    residualArrow.cone.material.opacity = 0.9;
    residualArrow.visible = false;
    residualArrow.renderOrder = 5;
    group.add(residualArrow);

    const ringGeometry = new THREE.TorusGeometry(1.004, 0.0052, 8, 128);
    const ringSpec = {
      x: [0xff8b82, new THREE.Euler(0, Math.PI / 2, 0)],
      y: [0x7fe6b0, new THREE.Euler(Math.PI / 2, 0, 0)],
      z: [0x73ccff, new THREE.Euler(0, 0, 0)],
    };
    const rings = {};
    for (const [axis, [color, rotation]] of Object.entries(ringSpec)) {
      const ring = new THREE.Mesh(
        ringGeometry,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.7,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      ring.rotation.copy(rotation);
      ring.visible = false;
      ring.renderOrder = 4;
      group.add(ring);
      rings[axis] = ring;
    }

    return {
      group,
      referenceGrid,
      heatmap,
      heatmapGeometry,
      heatmapPosAttr,
      heatmapColorAttr,
      heatmapPositions,
      heatmapColors,
      referenceGrid,
      surface,
      depthShell,
      trail,
      trailMaterial,
      currentArrow,
      currentDot,
      residualArrow,
      rings,
    };
  }

  applyEngineVisibility() {
    const spatial = this.engine === 'spatial';
    this.worldGroup.visible = spatial;
    this.spatialTrail.line.visible = spatial;
    this.rpm.group.visible = !spatial;
    this.sensor.visible = spatial;
    if (this.axisGizmo?.x) {
      for (const element of Object.values(this.axisGizmo)) element.style.display = spatial ? '' : 'none';
    }
    // The CSS container is hidden by the engine-specific rule; explicitly stop
    // pointer-mapped UI from showing through if the class is absent.
    const gizmo = document.querySelector('.axis-gizmo');
    if (gizmo) gizmo.style.display = spatial ? '' : 'none';
  }

  applySensorPose(frame) {
    if (!frame) {
      this.sensor.position.set(0, 0, 0);
      this.sensor.quaternion.identity();
      this.latestQ = [1, 0, 0, 0];
      return;
    }
    const q = frame.q || [1, 0, 0, 0];
    this.latestQ = q;
    if (this.engine === 'rpm') {
      this.sensor.position.set(0, 0, 0);
      this.sensor.quaternion.identity();
    } else if (Array.isArray(frame.pos)) {
      this.sensor.position.set(frame.pos[0], frame.pos[1], frame.pos[2]);
      this.sensor.quaternion.set(q[1], q[2], q[3], q[0]).normalize();
    }
  }

  updateFrame(frame) {
    this.latestFrame = frame;
    this.appendSpatialTrail(frame);
    this.appendRpmTrail(frame);
    this.updateRpmCurrent(frame);
    this.applySensorPose(frame);
  }

  appendSpatialTrail(frame) {
    if (!frame || !Array.isArray(frame.pos) || frame.pos.length < 3) return;
    const x = Number(frame.pos[0]);
    const y = Number(frame.pos[1]);
    const z = Number(frame.pos[2]);
    if (![x, y, z].every(Number.isFinite)) return;
    const last = this.spatialLast;
    if (last) {
      if (this.spatialSegments >= MAX_SPATIAL_SEGMENTS) this.compactSpatialTrail();
      const color = this.rpmColor(frame.color || '#38bdf8');
      const base = this.spatialSegments * 6;
      const p = this.spatialTrail.positions;
      const c = this.spatialTrail.colors;
      p[base] = last.x;
      p[base + 1] = last.y;
      p[base + 2] = last.z;
      p[base + 3] = x;
      p[base + 4] = y;
      p[base + 5] = z;
      c[base] = color.r;
      c[base + 1] = color.g;
      c[base + 2] = color.b;
      c[base + 3] = color.r;
      c[base + 4] = color.g;
      c[base + 5] = color.b;
      this.spatialSegments += 1;
      this.spatialDirty = true;
    }
    this.spatialLast = { x, y, z };
  }

  compactSpatialTrail() {
    const keep = Math.floor(MAX_SPATIAL_SEGMENTS / 2);
    const startSegment = this.spatialSegments - keep;
    if (startSegment <= 0) return;
    const startVertex = startSegment * 2;
    this.spatialTrail.positions.copyWithin(0, startVertex * 3, this.spatialSegments * 2 * 3);
    this.spatialTrail.colors.copyWithin(0, startVertex * 3, this.spatialSegments * 2 * 3);
    this.spatialSegments = keep;
    this.spatialDirty = true;
  }

  appendRpmTrail(frame) {
    if (!frame || !Array.isArray(frame.body_A)) return;
    const ax = Number(frame.body_A[0]);
    const ay = Number(frame.body_A[1]);
    const az = Number(frame.body_A[2]);
    const norm = Math.hypot(ax, ay, az);
    if (!Number.isFinite(norm) || norm < 0.1) return;
    const point = { x: ax / norm, y: ay / norm, z: az / norm };
    const last = this.rpmPoints[this.rpmPoints.length - 1];
    if (last) {
      const dx = point.x - last.x;
      const dy = point.y - last.y;
      const dz = point.z - last.z;
      if (dx * dx + dy * dy + dz * dz <= 1e-10) return;
    }
    this.rpmPoints.push(point);
    if (this.rpmPoints.length > MAX_RPM_POINTS) this.compactRpmTrail();
    this.rpmSegments = Math.max(0, this.rpmPoints.length - 1);
    this.rpmDirty = true;
    this.rpmLast = point;
  }

  compactRpmTrail() {
    const keep = Math.floor(MAX_RPM_POINTS / 2);
    if (this.rpmPoints.length <= keep) return;
    this.rpmPoints = this.rpmPoints.slice(-keep);
    this.rpmSegments = Math.max(0, this.rpmPoints.length - 1);
    this.rpmDirty = true;
  }

  rebuildRpmTrail() {
    if (!this.rpm) return;
    const points = this.rpmPoints;
    const positions = new Float32Array(points.length * 3);
    for (let i = 0; i < points.length; i += 1) {
      positions[i * 3] = points[i].x * 1.006;
      positions[i * 3 + 1] = points[i].y * 1.006;
      positions[i * 3 + 2] = points[i].z * 1.006;
    }
    const geometry = new LineGeometry();
    if (positions.length >= 6) geometry.setPositions(positions);
    this.rpm.trail.geometry.dispose();
    this.rpm.trail.geometry = geometry;
    this.rpm.trail.visible = this.rpmShowGvt && points.length >= 2;
    this.rpmTrailBuiltAt = performance.now();
    this.rpmDirty = false;
  }

  updateRpmCurrent(frame) {
    if (!this.rpm) return;
    const arrow = this.rpm.currentArrow;
    const dot = this.rpm.currentDot;
    dot.visible = false;
    const visible = this.rpmSphereFill === 'transparent' && this.rpmShowCurrent;
    if (!visible || !frame || !Array.isArray(frame.body_A)) {
      arrow.visible = false;
      return;
    }
    const ax = Number(frame.body_A[0]);
    const ay = Number(frame.body_A[1]);
    const az = Number(frame.body_A[2]);
    const norm = Math.hypot(ax, ay, az);
    if (!Number.isFinite(norm) || norm < 0.1) {
      arrow.visible = false;
      return;
    }
    const direction = new THREE.Vector3(ax / norm, ay / norm, az / norm);
    arrow.setDirection(direction);
    arrow.setLength(1.18, 0.12, 0.06);
    arrow.visible = true;
  }

  setRpmHeatmap(heatmap) {
    if (!this.rpm) return;
    const counts = heatmap && Array.isArray(heatmap.counts) ? heatmap.counts : null;
    const latBins = heatmap?.lat_bins || 18;
    const lonBins = heatmap?.lon_bins || 36;
    if (!counts || counts.length !== latBins * lonBins) {
      this.rpm.heatmapGeometry.setDrawRange(0, 0);
      this.heatmapCount = 0;
      return;
    }
    let maxCount = 0;
    for (const count of counts) if (count > maxCount) maxCount = count;
    if (maxCount <= 0) {
      this.rpm.heatmapGeometry.setDrawRange(0, 0);
      this.heatmapCount = 0;
      return;
    }
    const low = new THREE.Color(0x1d4ed8);
    const mid = new THREE.Color(0x22d3ee);
    const high = new THREE.Color(0xfde047);
    const positions = this.rpm.heatmapPositions;
    const colors = this.rpm.heatmapColors;
    let countIndex = 0;
    const logMax = Math.log1p(maxCount);
    for (let index = 0; index < counts.length; index += 1) {
      const count = counts[index];
      if (!count) continue;
      const latIndex = Math.floor(index / lonBins);
      const lonIndex = index % lonBins;
      const lat = -Math.PI / 2 + (latIndex + 0.5) * Math.PI / latBins;
      const lon = -Math.PI + (lonIndex + 0.5) * 2 * Math.PI / lonBins;
      const cosLat = Math.cos(lat);
      const radius = 1.006;
      positions[countIndex * 3] = cosLat * Math.cos(lon) * radius;
      positions[countIndex * 3 + 1] = cosLat * Math.sin(lon) * radius;
      positions[countIndex * 3 + 2] = Math.sin(lat) * radius;
      const intensity = Math.log1p(count) / logMax;
      const color = intensity < 0.5
        ? low.clone().lerp(mid, intensity * 2)
        : mid.clone().lerp(high, (intensity - 0.5) * 2);
      colors[countIndex * 3] = color.r;
      colors[countIndex * 3 + 1] = color.g;
      colors[countIndex * 3 + 2] = color.b;
      countIndex += 1;
    }
    this.rpm.heatmapPosAttr.needsUpdate = true;
    this.rpm.heatmapColorAttr.needsUpdate = true;
    this.rpm.heatmapGeometry.setDrawRange(0, countIndex);
    this.heatmapCount = countIndex;
    this.rpm.heatmap.visible = this.rpmShowHeatmap;
  }

  setRpmResidual(windowMetrics) {
    this.rpmResidualVector = Array.isArray(windowMetrics?.residual_g_vector)
      ? windowMetrics.residual_g_vector
      : [0, 0, 0];
    this.updateRpmCumulativeVector();
  }

  updateRpmCumulativeVector() {
    if (!this.rpm) return;
    const arrow = this.rpm.residualArrow;
    const visible = this.rpmSphereFill === 'transparent' && this.rpmShowCumulative;
    const values = this.rpmResidualVector;
    const x = Number(values?.[0] || 0);
    const y = Number(values?.[1] || 0);
    const z = Number(values?.[2] || 0);
    const norm = Math.hypot(x, y, z);
    if (!visible || norm < 1e-9) {
      arrow.visible = false;
      return;
    }
    arrow.setDirection(new THREE.Vector3(x / norm, y / norm, z / norm));
    const magnitudeG = norm / GRAVITY;
    arrow.setLength(Math.min(1.16, Math.max(0.16, magnitudeG * 1.18)), 0.08, 0.04);
    arrow.visible = true;
  }


  setRpmDisplay({ sphereFill, referenceGrid, showGvt, showHeatmap, showCurrent, showCumulative, imageBackground }) {
    if (!this.rpm) return;
    if (sphereFill !== undefined) this.rpmSphereFill = sphereFill === 'transparent' ? 'transparent' : 'white';
    if (referenceGrid !== undefined) this.rpmReferenceGrid = Boolean(referenceGrid);
    if (showGvt !== undefined) this.rpmShowGvt = Boolean(showGvt);
    if (showHeatmap !== undefined) this.rpmShowHeatmap = Boolean(showHeatmap);
    if (showCurrent !== undefined) this.rpmShowCurrent = Boolean(showCurrent);
    if (showCumulative !== undefined) this.rpmShowCumulative = Boolean(showCumulative);
    if (imageBackground !== undefined) this.rpmImageBackground = imageBackground === 'transparent' ? 'transparent' : 'white';
    this.rpm.referenceGrid.visible = this.rpmReferenceGrid;
    this.rpm.surface.visible = this.rpmSphereFill === 'white';
    this.rpm.depthShell.visible = false;
    this.rpm.heatmap.visible = this.rpmShowHeatmap;
    this.rpm.trail.visible = this.rpmShowGvt;
    this.updateRpmCurrent(this.latestFrame);
    this.updateRpmCumulativeVector();
  }

  captureRpmPng(size = 1800) {
    if (!this.ready || this.engine !== 'rpm') return null;
    const target = Math.max(256, Math.round(size));
    const previousSize = this.renderer.getSize(new THREE.Vector2());
    const previousPixelRatio = this.renderer.getPixelRatio();
    const previousAspect = this.camera.aspect;
    const previousClear = new THREE.Color();
    this.renderer.getClearColor(previousClear);
    const previousAlpha = this.renderer.getClearAlpha();
    const previousResolution = this.rpm.trailMaterial.resolution.clone();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(target, target, false);
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();
    this.rpm.trailMaterial.resolution.set(target, target);
    this.renderer.setClearColor(0xffffff, this.rpmImageBackground === 'white' ? 1 : 0);
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png');
    this.renderer.setPixelRatio(previousPixelRatio);
    this.renderer.setSize(previousSize.x, previousSize.y, true);
    this.camera.aspect = previousAspect;
    this.camera.updateProjectionMatrix();
    this.rpm.trailMaterial.resolution.copy(previousResolution);
    this.renderer.setClearColor(previousClear, previousAlpha);
    this.renderer.render(this.scene, this.camera);
    return dataUrl;
  }

  captureRpmSvg(size = 1800) {
    if (!this.ready || this.engine !== 'rpm' || !this.rpm) return null;
    const target = Math.max(256, Math.round(size));
    const previousAspect = this.camera.aspect;
    const renderer = this.svgRenderer || (this.svgRenderer = new SVGRenderer());
    const ns = 'http://www.w3.org/2000/svg';
    renderer.setSize(target, target);
    renderer.setQuality('high');
    renderer.setClearColor('#ffffff');
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);

    const hidden = [];
    const hide = (object) => {
      if (!object) return;
      hidden.push({ object, visible: object.visible });
      object.visible = false;
    };
    const labels = [];
    hide(this.rpm.trail);
    hide(this.rpm.heatmap);
    this.rpm.group.traverse((object) => {
      if (object.isMesh && object.material?.map && object.userData?.inspectorLabel) {
        labels.push(object);
        hide(object);
      }
    });

    let temporaryTrail = null;
    if (this.rpmShowGvt && this.rpmPoints.length >= 2) {
      const stride = Math.max(1, Math.ceil(this.rpmPoints.length / 3000));
      const points = [];
      for (let index = 0; index < this.rpmPoints.length; index += stride) points.push(this.rpmPoints[index]);
      const last = this.rpmPoints[this.rpmPoints.length - 1];
      if (points[points.length - 1] !== last) points.push(last);
      const positions = new Float32Array(points.length * 3);
      for (let index = 0; index < points.length; index += 1) {
        positions[index * 3] = points[index].x * 1.006;
        positions[index * 3 + 1] = points[index].y * 1.006;
        positions[index * 3 + 2] = points[index].z * 1.006;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      temporaryTrail = new THREE.Line(geometry, new THREE.LineBasicMaterial({
        color: 0xff3b30,
        linewidth: 2,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        toneMapped: false,
      }));
      temporaryTrail.frustumCulled = false;
      temporaryTrail.renderOrder = 3;
      this.rpm.group.add(temporaryTrail);
    }

    renderer.render(this.scene, this.camera);
    const svg = renderer.domElement;
    svg.removeAttribute('style');
    svg.setAttribute('xmlns', ns);
    if (this.rpmImageBackground === 'white') {
      const background = document.createElementNS(ns, 'rect');
      background.setAttribute('x', String(-target / 2));
      background.setAttribute('y', String(-target / 2));
      background.setAttribute('width', String(target));
      background.setAttribute('height', String(target));
      background.setAttribute('fill', '#ffffff');
      svg.insertBefore(background, svg.firstChild);
    }

    const labelGroup = document.createElementNS(ns, 'g');
    const center = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const xDirection = new THREE.Vector3();
    const yDirection = new THREE.Vector3();
    const point = new THREE.Vector3();
    const project = (vector) => {
      point.copy(vector).project(this.camera);
      return { x: point.x * target / 2, y: -point.y * target / 2 };
    };
    for (const label of labels) {
      const width = label.userData.inspectorLabelWidth || 0.84;
      const height = label.userData.inspectorLabelHeight || 0.2;
      label.getWorldPosition(center);
      label.getWorldQuaternion(quaternion);
      xDirection.set(1, 0, 0).applyQuaternion(quaternion).normalize();
      yDirection.set(0, 1, 0).applyQuaternion(quaternion).normalize();
      const middle = project(center);
      const left = project(point.copy(center).addScaledVector(xDirection, -width / 2));
      const right = project(point.copy(center).addScaledVector(xDirection, width / 2));
      const bottom = project(point.copy(center).addScaledVector(yDirection, -height / 2));
      const top = project(point.copy(center).addScaledVector(yDirection, height / 2));
      const dx = right.x - left.x;
      const dy = right.y - left.y;
      const angle = Math.atan2(dy, dx) * 180 / Math.PI;
      const heightPx = Math.hypot(top.x - bottom.x, top.y - bottom.y);
      const fontSize = Math.max(6, heightPx * 0.5);
      const text = document.createElementNS(ns, 'text');
      text.setAttribute('x', '0');
      text.setAttribute('y', '0');
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'central');
      text.setAttribute('font-family', 'SFMono-Regular, Menlo, Consolas, monospace');
      text.setAttribute('font-size', fontSize.toFixed(2));
      text.setAttribute('font-weight', '600');
      text.setAttribute('fill', label.userData.inspectorLabelColor || '#66666b');
      text.setAttribute('fill-opacity', '0.9');
      text.setAttribute('transform', `translate(${middle.x.toFixed(2)} ${middle.y.toFixed(2)}) rotate(${angle.toFixed(2)})`);
      text.textContent = label.userData.inspectorLabel;
      labelGroup.appendChild(text);
    }
    svg.appendChild(labelGroup);
    const serialized = new XMLSerializer().serializeToString(svg);

    if (temporaryTrail) {
      this.rpm.group.remove(temporaryTrail);
      temporaryTrail.geometry.dispose();
      temporaryTrail.material.dispose();
    }
    for (const item of hidden) item.object.visible = item.visible;
    this.camera.aspect = previousAspect;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    return `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`;
  }

  setInspection(mode, single, dual) {
    this.inspection = { mode, single, dual };
    if (!this.rpm) return;
    const show = { x: false, y: false, z: false };
    if (mode === 'single') show[single] = true;
    else if (mode === 'dual') {
      for (const axis of String(dual || 'xy')) show[axis] = true;
    }
    for (const axis of ['x', 'y', 'z']) {
      this.rpm.rings[axis].visible = Boolean(show[axis]);
    }
  }

  resetCamera() {
    if (this.engine === 'rpm') {
      this.controls.target.copy(RPM_TARGET);
      this.camera.position.copy(RPM_TARGET).add(RPM_OFFSET);
      this.controls.minDistance = 1.35;
      this.controls.maxDistance = 22;
    } else {
      const target = this.sensor?.position ? this.sensor.position.clone() : SPATIAL_TARGET.clone();
      this.controls.target.copy(target);
      this.camera.position.copy(target).add(SPATIAL_OFFSET);
      this.controls.minDistance = 0.25;
      this.controls.maxDistance = 80;
    }
    this.controls.update();
  }

  setEngine(mode) {
    this.engine = mode === 'rpm' ? 'rpm' : 'spatial';
    if (!this.ready) return;
    this.applyEngineVisibility();
    this.applySensorPose(this.latestFrame);
    this.resetCamera();
  }

  setFollow(enabled) {
    this.follow = Boolean(enabled);
  }

  updateFollowCamera() {
    if (this.engine !== 'spatial' || !this.follow || !this.latestFrame) return;
    const delta = this.sensor.position.clone().sub(this.controls.target).multiplyScalar(0.12);
    if (delta.lengthSq() < 1e-12) return;
    this.controls.target.add(delta);
    this.camera.position.add(delta);
  }

  updateAxisGizmo() {
    if (!this.camera || this.engine !== 'spatial') return;
    const inverse = this.camera.quaternion.clone().invert();
    const center = 50;
    const radius = 31;
    for (const [key, vector] of [
      ['x', { x: 1, y: 0, z: 0 }],
      ['y', { x: 0, y: 1, z: 0 }],
      ['z', { x: 0, y: 0, z: 1 }],
    ]) {
      const dir = new THREE.Vector3(vector.x, vector.y, vector.z).applyQuaternion(inverse);
      const ex = center + dir.x * radius;
      const ey = center - dir.y * radius;
      const line = this.axisGizmo[key];
      if (line) {
        line.setAttribute('x2', ex.toFixed(1));
        line.setAttribute('y2', ey.toFixed(1));
      }
      const label = this.axisGizmo[`${key}Label`];
      if (label) {
        label.setAttribute('x', (center + dir.x * (radius + 11)).toFixed(1));
        label.setAttribute('y', (center - dir.y * (radius + 11) + 3).toFixed(1));
      }
    }
  }

  flush() {
    if (!this.ready) return;
    if (this.spatialDirty) {
      this.spatialTrail.posAttr.needsUpdate = true;
      this.spatialTrail.colorAttr.needsUpdate = true;
      this.spatialTrail.geometry.setDrawRange(0, this.spatialSegments * 2);
      this.spatialDirty = false;
    }
    if (this.rpmDirty && performance.now() - this.rpmTrailBuiltAt >= 45) {
      this.rebuildRpmTrail();
    }
  }

  clearSession() {
    this.latestFrame = null;
    this.latestQ = [1, 0, 0, 0];
    this.spatialSegments = 0;
    this.spatialLast = null;
    this.spatialDirty = false;
    this.spatialTrail.geometry.setDrawRange(0, 0);
    this.spatialTrail.posAttr.needsUpdate = true;
    this.spatialTrail.colorAttr.needsUpdate = true;

    this.rpmSegments = 0;
    this.rpmLast = null;
    this.rpmPoints = [];
    this.rpmDirty = false;
    this.rpmTrailBuiltAt = 0;
    this.rebuildRpmTrail();
    this.rpm.heatmapGeometry.setDrawRange(0, 0);
    this.heatmapCount = 0;
    this.rpm.currentArrow.visible = false;
    this.rpm.currentDot.visible = false;
    this.rpm.residualArrow.visible = false;
    this.applySensorPose(null);
    this.resetCamera();
  }

  getCounts() {
    return {
      spatialSegments: this.spatialSegments,
      rpmSegments: this.rpmSegments,
      heatmapCount: this.heatmapCount,
    };
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.rpm?.trailMaterial) this.rpm.trailMaterial.resolution.set(width, height);
  }

  render() {
    if (!this.ready) return;
    this.updateFollowCamera();
    this.controls.update();
    this.updateAxisGizmo();
    this.renderer.render(this.scene, this.camera);
  }
}
