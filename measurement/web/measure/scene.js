import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const GRAVITY = 9.80665;
const MAX_SPATIAL_SEGMENTS = 16000;
const MAX_RPM_SEGMENTS = 14000;
const HEATMAP_CAPACITY = 18 * 36;
const SPATIAL_OFFSET = new THREE.Vector3(1.15, -1.7, 1.05);
const SPATIAL_TARGET = new THREE.Vector3(0, 0, 0.12);
const RPM_OFFSET = new THREE.Vector3(2.35, -3.25, 1.95);
const RPM_TARGET = new THREE.Vector3(0, 0, 0);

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
    this.heatmapCount = 0;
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


    const wire = new THREE.Mesh(
      new THREE.SphereGeometry(1.0, 28, 18),
      new THREE.MeshBasicMaterial({
        color: 0x8e8e93,
        wireframe: true,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    wire.renderOrder = 1;
    group.add(wire);
    // Invisible depth-only shell: hides the far hemisphere without bringing
    // back a visible dark/grey sphere surface.
    const depthShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.994, 64, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, colorWrite: false, depthWrite: true }),
    );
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

    const trailPositions = new Float32Array(MAX_RPM_SEGMENTS * 2 * 3);
    const trailGeometry = new THREE.BufferGeometry();
    const trailPosAttr = new THREE.BufferAttribute(trailPositions, 3);
    trailPosAttr.setUsage(THREE.DynamicDrawUsage);
    trailGeometry.setAttribute('position', trailPosAttr);
    trailGeometry.setDrawRange(0, 0);
    const trail = new THREE.LineSegments(
      trailGeometry,
      new THREE.LineBasicMaterial({
        color: 0xff3b30,
        transparent: true,
        opacity: 0.95,
        linewidth: 2.5,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    trail.frustumCulled = false;
    trail.renderOrder = 3;
    group.add(trail);

    // World axes expressed in the sensor body frame.  The entire triad rotates
    // by q^-1 while the body-fixed sphere stays fixed, making the pure frame
    // rotation visible without introducing any translation.
    const worldAxes = new THREE.Group();
    const worldSpec = [
      [new THREE.Vector3(1, 0, 0), 0xff3b30, 'Xw', new THREE.Vector3(1.46, 0, 0)],
      [new THREE.Vector3(0, 1, 0), 0x248a3d, 'Yw', new THREE.Vector3(0, 1.46, 0)],
      [new THREE.Vector3(0, 0, 1), 0x0071e3, 'Zw', new THREE.Vector3(0, 0, 1.46)],
    ];
    for (const [direction, color, label, labelPos] of worldSpec) {
      const arrow = new THREE.ArrowHelper(direction, new THREE.Vector3(0, 0, 0), 1.35, color, 0.075, 0.034);
      for (const material of [arrow.line.material, arrow.cone.material]) {
        material.transparent = true;
        material.opacity = 0.58;
        material.depthWrite = false;
      }
      arrow.renderOrder = 7;
      worldAxes.add(arrow);
      const sprite = makeLabelSprite(label, colorToHex(new THREE.Color(color)), 0.13);
      sprite.position.copy(labelPos);
      worldAxes.add(sprite);
    }
    group.add(worldAxes);

    const currentArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, 0),
      1.23,
      0xf8fafc,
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
      0xc4b5fd,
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
      wire,
      heatmap,
      heatmapGeometry,
      heatmapPosAttr,
      heatmapColorAttr,
      heatmapPositions,
      heatmapColors,
      trail,
      trailGeometry,
      trailPosAttr,
      trailPositions,
      worldAxes,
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
      if (this.rpm?.worldAxes) this.rpm.worldAxes.quaternion.identity();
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
    if (this.rpm?.worldAxes) {
      this.rpm.worldAxes.quaternion.set(-q[1], -q[2], -q[3], q[0]).normalize();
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
    const last = this.rpmLast;
    if (last) {
      const dx = point.x - last.x;
      const dy = point.y - last.y;
      const dz = point.z - last.z;
      if (dx * dx + dy * dy + dz * dz > 1e-10) {
        if (this.rpmSegments >= MAX_RPM_SEGMENTS) this.compactRpmTrail();
        const base = this.rpmSegments * 6;
        const p = this.rpm.trailPositions;
        const r = 1.006;
        p[base] = last.x * r;
        p[base + 1] = last.y * r;
        p[base + 2] = last.z * r;
        p[base + 3] = point.x * r;
        p[base + 4] = point.y * r;
        p[base + 5] = point.z * r;
        this.rpmSegments += 1;
        this.rpmDirty = true;
      }
    }
    this.rpmLast = point;
  }

  compactRpmTrail() {
    const keep = Math.floor(MAX_RPM_SEGMENTS / 2);
    const startSegment = this.rpmSegments - keep;
    if (startSegment <= 0) return;
    const startVertex = startSegment * 2;
    this.rpm.trailPositions.copyWithin(0, startVertex * 3, this.rpmSegments * 2 * 3);
    this.rpmSegments = keep;
    this.rpmDirty = true;
  }

  updateRpmCurrent(frame) {
    if (!this.rpm) return;
    const arrow = this.rpm.currentArrow;
    const dot = this.rpm.currentDot;
    // The current-vector highlight was removed; only the GVT trail is shown.
    arrow.visible = false;
    dot.visible = false;
    return;
    if (!frame || !Array.isArray(frame.body_A)) {
      arrow.visible = false;
      dot.visible = false;
      return;
    }
    const ax = Number(frame.body_A[0]);
    const ay = Number(frame.body_A[1]);
    const az = Number(frame.body_A[2]);
    const norm = Math.hypot(ax, ay, az);
    if (!Number.isFinite(norm) || norm < 0.1) {
      arrow.visible = false;
      dot.visible = false;
      return;
    }
    const dir = new THREE.Vector3(ax / norm, ay / norm, az / norm);
    arrow.setDirection(dir);
    arrow.position.set(0, 0, 0);
    arrow.visible = true;
    dot.position.copy(dir).multiplyScalar(1.006);
    dot.visible = true;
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
  }

  setRpmResidual(windowMetrics) {
    // Residual gravity remains numeric in the RPM engine card; the sphere now
    // shows only the red GVT trail (plus axes and guide rings).
    if (this.rpm) this.rpm.residualArrow.visible = false;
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
    if (this.rpmDirty) {
      this.rpm.trailPosAttr.needsUpdate = true;
      this.rpm.trailGeometry.setDrawRange(0, this.rpmSegments * 2);
      this.rpmDirty = false;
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
    this.rpmDirty = false;
    this.rpm.trailGeometry.setDrawRange(0, 0);
    this.rpm.trailPosAttr.needsUpdate = true;
    this.rpm.heatmapGeometry.setDrawRange(0, 0);
    this.heatmapCount = 0;
    this.rpm.currentArrow.visible = false;
    this.rpm.currentDot.visible = false;
    this.rpm.residualArrow.visible = false;
    this.rpm.worldAxes.quaternion.identity();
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
  }

  render() {
    if (!this.ready) return;
    this.updateFollowCamera();
    this.controls.update();
    this.updateAxisGizmo();
    this.renderer.render(this.scene, this.camera);
  }
}
