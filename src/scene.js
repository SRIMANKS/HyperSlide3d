import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { assignPieceColors, defaultPalette, palettes } from './palettes.js';
import { shuffled } from './puzzle/generation-tools.js';
import { cellIndex, exitPosition, fixedCells, positionInBounds } from './puzzle/grid.js';
import { coversCell, hasEscaped, shift, SIZE, TARGET_ID } from './puzzle/rules.js';

const HALF = SIZE / 2;
const VECTORS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, 0, 1),
];

const viewPositions = [[6.5, 5.35, 8.7], [3.1, 10.7, 4.8], [-6.5, 5.35, -8.7]];
const slideMs = 125;
const popMs = 175;
const exitTrim = '#818181';

function worldCenter(position, size) {
  return new THREE.Vector3(...position.map((value, axis) => value + size[axis] / 2 - HALF));
}

function lines(points, color, opacity) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color, transparent: true, opacity, depthWrite: false,
  }));
}

function makeCage(scene) {
  const geometry = new THREE.BoxGeometry(SIZE, SIZE, SIZE);
  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: 0xa0a0a0, transparent: true, opacity: 0.43 }),
  );
  geometry.dispose();
  scene.add(outline);
  const grids = [];
  for (let axis = 0; axis < 3; axis += 1) {
    for (const sign of [-1, 1]) {
      const [across, down] = [0, 1, 2].filter(dimension => dimension !== axis);
      const points = [];
      for (let mark = -HALF + 1; mark < HALF; mark += 1) {
        for (const [stationary, moving] of [[across, down], [down, across]]) {
          for (const end of [-HALF, HALF]) {
            const point = [];
            point[axis] = sign * HALF;
            point[stationary] = mark;
            point[moving] = end;
            points.push(...point);
          }
        }
      }
      const grid = lines(points, 0xa0a0a0, 0.34);
      scene.add(grid);
      grids.push({ grid, axis, sign });
    }
  }
  return { outline, grids };
}

function makeExitGlow(color, dark) {
  const glowGeometry = new THREE.BufferGeometry();
  glowGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.49, 0.48, 0.01, 0.49, 0.48, 0.01,
    -0.65, 0.70, 0.75, 0.65, 0.70, 0.75,
  ], 3));
  glowGeometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  glowGeometry.setIndex([0, 1, 2, 2, 1, 3]);
  const glowMaterial = new THREE.ShaderMaterial({
    uniforms: {
      glow: { value: new THREE.Color(color) },
      opacity: { value: dark ? 0.72 : 0.54 },
    },
    vertexShader: `
      varying vec2 glowUV;
      void main() {
        glowUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 glow;
      uniform float opacity;
      varying vec2 glowUV;
      void main() {
        float sides = smoothstep(0.0, 0.13, min(glowUV.x, 1.0 - glowUV.x));
        float falloff = pow(1.0 - glowUV.y, 2.35);
        gl_FragColor = vec4(glow, opacity * sides * falloff);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
  });
  const glow = new THREE.Mesh(glowGeometry, glowMaterial);
  glow.name = 'exit-glow';
  return glow;
}

function makePortal(exit, dark, color) {
  const portal = new THREE.Group();
  const normal = VECTORS[exit.axis].clone().multiplyScalar(exit.direction);
  portal.position.copy(worldCenter(exitPosition(exit), [1, 1, 1])).addScaledVector(normal, 0.51);
  portal.quaternion.setFromUnitVectors(VECTORS[2], normal);

  const edgeMaterial = new THREE.MeshBasicMaterial({ color: exitTrim });
  const capColor = color ?? (dark ? '#c6c6c6' : '#555555');
  const capMaterial = new THREE.MeshBasicMaterial({ color: capColor });
  const glow = color && makeExitGlow(color, dark);
  const edgeGeometry = new THREE.BoxGeometry(1.02, 0.055, 0.035);
  const capGeometry = new THREE.BoxGeometry(0.85, 0.022, 0.015);
  for (let side = 0; side < 4; side += 1) {
    const rim = new THREE.Group();
    rim.rotation.z = side * Math.PI / 2;
    const edge = new THREE.Mesh(edgeGeometry, edgeMaterial);
    edge.position.y = 0.483;
    const cap = new THREE.Mesh(capGeometry, capMaterial);
    cap.position.set(0, 0.49, 0.02);
    if (glow) rim.add(glow.clone());
    rim.add(edge, cap);
    portal.add(rim);
  }
  return portal;
}

function makeGhost(size, color) {
  const geometry = new THREE.BoxGeometry(...size.map(value => value - 0.025));
  const ghost = new THREE.Group();
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({
    color, transparent: true, opacity: 0.88, depthTest: false, depthWrite: false,
  }));
  const fill = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.14, depthWrite: false,
  }));
  outline.renderOrder = 4;
  ghost.add(fill, outline);
  return ghost;
}

function disposeGroup(group) {
  const geometries = new Set();
  const materials = new Set();
  group.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  group.removeFromParent();
}

export class PuzzleScene {
  constructor(container, onViewChange) {
    this.container = container;
    this.onViewChange = onViewChange;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 50);
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xffffff, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.setAttribute('aria-label', 'Interactive 3D puzzle board');
    this.canvas.tabIndex = 0;
    container.append(this.canvas);

    this.scene.add(new THREE.HemisphereLight(0xf8f9ff, 0x777777, 1.22));
    const key = new THREE.DirectionalLight(0xfff6e8, 2.65);
    key.position.set(-3.1, 11.4, 4.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -5.2, right: 5.2, bottom: -5.2, top: 5.2, near: 0.5, far: 23 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = 0.023;
    key.shadow.bias = -0.00015;
    key.shadow.radius = 5.5;
    const fill = new THREE.DirectionalLight(0xeaf1ff, 0.62);
    fill.position.set(6, 4, -3);
    this.viewFill = new THREE.DirectionalLight(0xffffff, 0);
    this.floorShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.29, depthWrite: false }),
    );
    this.floorShadow.rotation.x = -Math.PI / 2;
    this.floorShadow.position.y = -HALF - 0.035;
    this.floorShadow.receiveShadow = true;
    this.scene.add(key, fill, this.viewFill, this.floorShadow);
    const { outline, grids } = makeCage(this.scene);
    this.cageOutline = outline;
    this.grids = grids;
    this.palette = palettes[defaultPalette];
    this.pieceColors = new Map();
    this.guideColor = '#dedede';
    this.viewIndex = 0;
    this.occlusionRay = new THREE.Ray();
    this.bounds = new THREE.Box3();
    this.meshes = new Map();
    this.pointer = new THREE.Vector2();
    this.raycaster = new THREE.Raycaster();
    this.orbit = new THREE.Spherical(12, 0.95, 0.65);
    this.snap = null;
    this.frame = 0;
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const halfHeight = Math.max(4.02, 3.45 / aspect);
    this.camera.left = -halfHeight * aspect;
    this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.invalidate();
  }

  setBoard(board, { animateEntrance = false } = {}) {
    if (this.blockGroup) disposeGroup(this.blockGroup);
    if (this.portal) disposeGroup(this.portal);
    this.blockGroup = new THREE.Group();
    this.meshes.clear();
    this.opening = null;
    this.preview = null;
    this.peek = false;
    this.clearBurst();
    this.impactAnimation?.cancel();
    this.revealSelection = false;
    this.selected = null;
    this.hovered = null;
    this.board = board;
    this.pieceColors = assignPieceColors(board.pieces, this.palette);
    this.basis = board.basis;
    this.portal = makePortal(board.exit, this.dark, this.exitGlow);
    this.scene.add(this.blockGroup, this.portal);
    for (const piece of board.pieces) {
      const dims = piece.size.map(value => value - 0.064);
      const color = this.pieceColors.get(piece.id);
      const material = new THREE.MeshStandardMaterial({
        color, roughness: 0.62, metalness: 0.02, emissive: color,
      });
      const box = new THREE.Mesh(new RoundedBoxGeometry(...dims, 3, 0.07), material);
      box.castShadow = true;
      box.receiveShadow = true;
      if (piece.id === TARGET_ID) box.visible = !hasEscaped(board);
      box.userData.pieceId = piece.id;
      box.position.copy(worldCenter(piece.position, piece.size));
      this.blockGroup.add(box);
      this.meshes.set(piece.id, {
        box, target: box.position.clone(),
        halfSize: new THREE.Vector3(...dims).multiplyScalar(0.5),
      });
    }
    this.clearSnap();
    this.updateSightline();
    if (animateEntrance && !this.reducedMotion && !hasEscaped(board)) {
      const pieces = shuffled([...this.meshes.values()], Math.random);
      const stagger = Math.min(30, 300 / Math.max(1, pieces.length - 1));
      this.opening = { pieces, stagger, started: null };
      for (const { box } of pieces) box.visible = false;
    }
    this.center();
  }

  finishOpening() {
    if (!this.opening) return;
    for (const { box, target } of this.opening.pieces) {
      box.position.copy(target);
      box.scale.setScalar(1);
      box.visible = true;
    }
    this.opening = null;
    this.blockGroup.updateMatrixWorld(true);
    this.invalidate();
  }

  renderOpening(time) {
    if (!this.opening) return false;
    this.opening.started ??= time;
    const { pieces, stagger, started } = this.opening;
    const elapsed = time - started;
    if (elapsed >= popMs + stagger * (pieces.length - 1)) {
      this.opening = null;
      for (const { box } of pieces) box.visible = true;
      return false;
    }
    for (const [index, { box, target }] of pieces.entries()) {
      const progress = THREE.MathUtils.clamp((elapsed - index * stagger) / popMs, 0, 1);
      box.visible = progress > 0;
      if (!box.visible) continue;
      const remaining = 1 - progress;
      box.position.y = target.y + 0.22 * remaining ** 3;
      box.scale.setScalar(1 + remaining ** 2 * (0.9 - 1.9 * remaining));
    }
    return true;
  }

  updateBoard(board, impact = null) {
    this.finishOpening();
    const escaped = hasEscaped(board);
    const justEscaped = escaped && this.board !== board && !hasEscaped(this.board);
    if (!escaped) this.clearBurst();
    this.preview = null;
    this.clearSnap();
    if (this.board !== board) {
      this.revealSelection = false;
    }
    this.board = board;
    for (const piece of board.pieces) {
      const mesh = this.meshes.get(piece.id);
      mesh.target.copy(worldCenter(piece.position, piece.size));
      const hitAxis = impact?.id === piece.id ? impact.axis : null;
      const exiting = justEscaped && piece.id === TARGET_ID && !this.reducedMotion;
      if (exiting) mesh.target.addScaledVector(VECTORS[board.exit.axis], board.exit.direction * 1.5);
      mesh.box.visible = !escaped || piece.id !== TARGET_ID || exiting;
      if (hitAxis == null && mesh.box.position.distanceToSquared(mesh.target) < 0.000001) {
        mesh.motion = null;
        continue;
      }
      mesh.motion = {
        origin: mesh.box.position.clone(), started: performance.now() + (exiting ? 60 : 0),
        duration: exiting ? 155 : slideMs, exiting, hitAxis,
      };
    }
    if (impact && !this.reducedMotion) {
      const offset = this.screenAxes()[impact.axis].normalize().multiplyScalar(Math.sign(impact.distance) * 1.5);
      this.impactAnimation?.cancel();
      this.impactAnimation = this.canvas.animate([
        { transform: 'translate(0, 0)' }, { transform: `translate(${offset.x}px, ${offset.y}px)`, offset: 0.35 },
        { transform: 'translate(0, 0)' },
      ], { duration: 80, delay: slideMs });
    }
    if (justEscaped && !this.reducedMotion && this.exitGlow) this.startBurst(board);
    this.updateSightline();
    this.invalidate();
  }

  center(index = 0) {
    this.viewIndex = index;
    const position = new THREE.Vector3();
    const local = viewPositions[index];
    this.basis?.forEach((axis, index) => position.setComponent(
      Math.abs(axis) - 1, local[index] * Math.sign(axis),
    ));
    if (position.lengthSq()) this.orbit.setFromVector3(position);
    this.updateView();
  }

  cycleView(direction) {
    this.center((this.viewIndex + direction + viewPositions.length) % viewPositions.length);
    return this.viewIndex;
  }

  setLayerPeek(enabled) {
    this.peek = enabled;
    this.invalidate();
  }

  rotate(dx, dy) {
    this.orbit.theta -= dx * 0.009;
    this.orbit.phi = THREE.MathUtils.clamp(this.orbit.phi - dy * 0.009, 0.065, Math.PI - 0.065);
    this.updateView();
  }

  setDisplay({ showGrid, reducedMotion, xray, palette, dark, exitGlow, blueprint = false }) {
    this.showGrid = showGrid;
    this.reducedMotion = reducedMotion;
    if (reducedMotion) {
      this.finishOpening();
      this.impactAnimation?.cancel();
      this.clearBurst();
    }
    this.xray = xray;
    const recolor = palette !== this.palette;
    const backdropChanged = dark !== this.dark;
    const guidesChanged = backdropChanged || blueprint !== this.blueprint;
    const replacePortal = backdropChanged || exitGlow !== this.exitGlow;
    this.palette = palette;
    this.dark = dark;
    this.blueprint = blueprint;
    this.exitGlow = exitGlow;
    if (!exitGlow) this.clearBurst();
    if (backdropChanged) {
      this.viewFill.intensity = dark ? 0.85 : 0.10;
      this.floorShadow.material.opacity = dark ? 0.34 : 0.29;
    }
    if (guidesChanged) {
      this.guideColor = dark ? (blueprint ? '#e9ce98' : '#dedede') : '#454545';
      const gridColor = dark ? (blueprint ? '#ad9368' : '#a0a0a0') : '#575757';
      this.cageOutline.material.color.set(gridColor);
      for (const { grid } of this.grids) grid.material.color.set(gridColor);
      this.snap?.traverse(object => object.material?.color.set(this.guideColor));
    }
    if (recolor && this.board) {
      this.pieceColors = assignPieceColors(this.board.pieces, palette);
      for (const [id, { box }] of this.meshes) {
        const color = this.pieceColors.get(id);
        box.material.color.set(color);
        box.material.emissive.set(color);
      }
    }
    if (this.portal && replacePortal) {
      disposeGroup(this.portal);
      this.portal = makePortal(this.board.exit, dark, exitGlow);
      this.scene.add(this.portal);
    }
    this.updateSightline();
    this.updateView();
  }

  updateView() {
    this.camera.position.setFromSpherical(this.orbit);
    // Fill the visible sides without adding a second shadow or flattening the top lighting.
    this.viewFill.position.copy(this.camera.position);
    this.viewFill.position.y *= 0.35;
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    for (const { grid, axis, sign } of this.grids) {
      const facing = this.camera.position.getComponent(axis) * sign;
      grid.visible = this.showGrid && facing < 0;
      grid.material.opacity = Math.min(0.34, -facing * 0.14);
    }
    this.onViewChange?.();
    this.invalidate();
  }

  pick(clientX, clientY) {
    if (this.opening) return null;
    const bounds = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((clientX - bounds.left) / bounds.width) * 2 - 1,
      -((clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.blockGroup.children, false);
    return (hits.find(hit => hit.object.material.opacity === 1) ?? hits[0])?.object.userData.pieceId ?? null;
  }

  screenAxes() {
    const origin = new THREE.Vector3().project(this.camera);
    return VECTORS.map(vector => {
      const projected = vector.clone().project(this.camera).sub(origin);
      return new THREE.Vector2(
        projected.x * this.container.clientWidth / 2,
        -projected.y * this.container.clientHeight / 2,
      );
    });
  }

  highlight(selected, hovered, reveal = this.revealSelection && selected === this.selected) {
    if (this.selected === selected && this.hovered === hovered && this.revealSelection === reveal) return;
    this.selected = selected;
    this.hovered = hovered;
    this.revealSelection = reveal;
    this.invalidate();
  }

  drag(piece, axis, distance, snapped) {
    const mesh = this.meshes.get(piece.id);
    this.preview = piece.id;
    mesh.box.scale.setScalar(1);
    mesh.box.position.copy(mesh.target).addScaledVector(VECTORS[axis], distance);
    if (snapped === 0) {
      this.clearSnap();
    } else {
      if (!this.snap) {
        this.snap = makeGhost(piece.size, this.guideColor);
        this.scene.add(this.snap);
      }
      this.snap.position.copy(mesh.target).addScaledVector(VECTORS[axis], snapped);
    }
    this.invalidate();
  }

  nudge(piece, axis, direction) {
    if (this.reducedMotion || !VECTORS[axis] || !direction) return;
    const mesh = this.meshes.get(piece.id);
    mesh.box.position.copy(mesh.target).addScaledVector(VECTORS[axis], 0.08 * direction);
    this.updateBoard(this.board);
  }

  clearSnap() {
    if (this.snap) disposeGroup(this.snap);
    this.snap = null;
  }

  startBurst({ exit }) {
    this.clearBurst();
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(14 * 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: this.exitGlow, size: 0.065, transparent: true, depthWrite: false, depthTest: false,
    });
    const points = new THREE.Points(geometry, material);
    const center = worldCenter(exitPosition(exit), [1, 1, 1]).addScaledVector(VECTORS[exit.axis], 0.52 * exit.direction);
    points.position.copy(center);
    points.visible = false;
    points.renderOrder = 5;
    points.frustumCulled = false;
    this.scene.add(points);
    this.burst = { points, started: performance.now() + 60, axis: exit.axis, direction: exit.direction };
  }

  clearBurst() {
    if (this.burst) disposeGroup(this.burst.points);
    this.burst = null;
  }

  renderBurst(time) {
    if (!this.burst) return false;
    const { points, started, axis, direction } = this.burst;
    const elapsed = time - started;
    if (elapsed < 0) return true;
    const progress = elapsed / 360;
    if (progress >= 1) {
      this.clearBurst();
      return false;
    }
    const spread = 0.44 + progress * 0.65;
    const [row, column] = [0, 1, 2].filter(index => index !== axis);
    const { position } = points.geometry.attributes;
    for (let index = 0; index < position.count; index += 1) {
      const angle = index * Math.PI * 2 / position.count;
      position.array[index * 3 + row] = Math.cos(angle) * spread;
      position.array[index * 3 + column] = Math.sin(angle) * spread;
      position.array[index * 3 + axis] = direction * progress * (0.8 + 0.2 * (index % 4));
    }
    position.needsUpdate = true;
    points.material.opacity = 1 - progress;
    points.visible = true;
    return true;
  }

  updateSightline() {
    if (this.sightline) disposeGroup(this.sightline);
    this.sightline = null;
    const board = this.board;
    if (!board || !this.xray || hasEscaped(board)) return;
    const { axis, direction } = board.exit;
    const exit = exitPosition(board.exit);
    const fixed = new Set(fixedCells(board));
    let depth = 0;
    for (let step = 0; step < SIZE; step += 1) {
      const cell = shift(exit, axis, -step * direction);
      if (!positionInBounds(cell) || fixed.has(cellIndex(cell)) || board.pieces.some(piece => coversCell(piece, cell))) break;
      depth += 1;
    }
    const start = worldCenter(exit, [1, 1, 1]).addScaledVector(VECTORS[axis], direction * 0.62);
    const end = start.clone().addScaledVector(VECTORS[axis], -direction * (depth + 0.12));
    const geometry = new THREE.BufferGeometry().setFromPoints([start, end]);
    const material = new THREE.LineDashedMaterial({
      color: this.exitGlow ?? this.guideColor, dashSize: 0.11, gapSize: 0.07, transparent: true,
      opacity: 0.72, depthTest: false, depthWrite: false,
    });
    this.sightline = new THREE.Line(geometry, material);
    this.sightline.computeLineDistances();
    this.sightline.renderOrder = 3;
    this.scene.add(this.sightline);
  }

  renderOcclusion() {
    const canSeeThrough = !this.peek && (this.xray || this.revealSelection) && this.board && !hasEscaped(this.board);
    const focus = canSeeThrough ? this.selected ?? TARGET_ID : null;
    if (focus) {
      this.occlusionRay.origin.copy(this.meshes.get(focus).box.position);
      this.camera.getWorldDirection(this.occlusionRay.direction).negate();
    }
    for (const [id, { box, halfSize }] of this.meshes) {
      this.bounds.min.copy(box.position).sub(halfSize);
      this.bounds.max.copy(box.position).add(halfSize);
      const faded = Boolean(focus && box.visible && id !== focus && this.occlusionRay.intersectsBox(this.bounds));
      if (box.material.transparent !== faded) {
        box.material.transparent = faded;
        box.material.depthWrite = !faded;
        box.material.needsUpdate = true;
      }
      box.material.opacity = faded ? 0.23 : 1;
      box.castShadow = !faded;
      box.material.emissiveIntensity = (id === TARGET_ID ? 0.085 : 0)
        + (id === this.selected ? 0.13 : id === this.hovered ? 0.08 : 0);
    }
  }

  invalidate() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(time => this.render(time));
  }

  render(time) {
    this.frame = 0;
    let moving = false;
    for (const [id, mesh] of this.meshes) {
      const { box, target, motion } = mesh;
      if (id === this.preview) continue;
      box.scale.setScalar(1);
      if (!motion || this.reducedMotion) {
        box.position.copy(target);
        if (motion?.exiting) box.visible = false;
        mesh.motion = null;
        continue;
      }
      const elapsed = time - motion.started;
      const progress = THREE.MathUtils.clamp(elapsed / motion.duration, 0, 1);
      const eased = motion.exiting ? progress ** 2 : 1 - (1 - progress) ** 3;
      box.position.lerpVectors(motion.origin, target, eased);
      const rebound = THREE.MathUtils.clamp((elapsed - motion.duration) / 90, 0, 1);
      if (motion.hitAxis != null) box.scale.setComponent(motion.hitAxis, 1 - Math.sin(Math.PI * rebound) * 0.028);
      if (progress < 1 || (motion.hitAxis != null && rebound < 1)) moving = true;
      else {
        if (motion.exiting) box.visible = false;
        mesh.motion = null;
      }
    }
    const opening = this.renderOpening(time);
    this.renderOcclusion();
    const bursting = this.renderBurst(time);
    if (this.peek) {
      for (const mesh of this.meshes.values()) {
        mesh.peekOffset = 0.2 * mesh.box.position.y;
        mesh.box.position.y += mesh.peekOffset;
      }
    }
    this.renderer.render(this.scene, this.camera);
    if (this.peek) for (const mesh of this.meshes.values()) mesh.box.position.y -= mesh.peekOffset;
    if (moving || opening || bursting) this.invalidate();
  }
}
