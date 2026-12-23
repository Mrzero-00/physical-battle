// 거실 디오라마 장면 (카메라·조명·방·소품·배치·고스트·캐릭터·작동 동기화)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRenderer } from '../core/Renderer';
import type { GoalDef } from '../sim/data/goals';
import { PARTS, POSES, type PartKind } from '../sim/data/parts';
import { FURNITURE, PROPS, ROOM, type Box3 } from '../sim/data/room';
import { gridPosition, type Layout } from '../sim/layout';
import { vec, type Vec3 } from '../sim/math';
import type { PropState, RunSim } from '../sim/run';
import { bodyGroup, characterGroup, ghostMaterial, placeGroup, solidGroup, solidMaterial, wedgeGeometry } from './meshes';

export type CameraMode = 'overview' | 'action' | 'follow' | 'result';

export interface GhostView {
  kind: PartKind | null;
  gx: number;
  gz: number;
  yMm: number;
  rot: number;
  state: 'place' | 'pick' | 'reject';
}

export interface CharacterView {
  x: number;
  z: number;
  yaw: number;
  visible: boolean;
  bob: number;
}

const PLAYER_COLORS = ['#ff7a5c', '#3cc6b4'];
const CAMERA_DIR = new THREE.Vector3(1, 1.2, 1.3).normalize();
const BASE_TARGET = new THREE.Vector3(0, 0.55, -0.1);
const SCREEN_RIGHT = new THREE.Vector3(CAMERA_DIR.z, 0, -CAMERA_DIR.x).normalize();
const SCREEN_UP = new THREE.Vector3().crossVectors(SCREEN_RIGHT, CAMERA_DIR.clone().negate()).normalize();
const FIT_MARGIN = 0.35;
const ROOM_POINTS: Vec3[] = [
  vec(ROOM.minX - 0.15, ROOM.wallHeight, ROOM.minZ - 0.15),
  vec(ROOM.maxX, ROOM.wallHeight, ROOM.minZ - 0.15),
  vec(ROOM.minX - 0.15, ROOM.wallHeight, ROOM.maxZ),
  vec(ROOM.minX, -0.2, ROOM.minZ),
  vec(ROOM.maxX, -0.2, ROOM.minZ),
  vec(ROOM.minX, -0.2, ROOM.maxZ),
  vec(ROOM.maxX, -0.2, ROOM.maxZ),
];

function coloredBox(box: Box3, color: string): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
  g.translate((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2);
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g.index ? g.toNonIndexed() : g;
}

function box3(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Box3 {
  return { min: vec(minX, minY, minZ), max: vec(maxX, maxY, maxZ) };
}

interface RunVisual {
  entity: number;
  body: number;
  group: THREE.Object3D;
  blades: THREE.Object3D | null;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 100);
  cameraMode: CameraMode = 'overview';

  private readonly staticRoot = new THREE.Group();
  private readonly layoutRoot = new THREE.Group();
  private readonly goalRoot = new THREE.Group();
  private readonly runRoot = new THREE.Group();
  private readonly markers = new THREE.Group();
  private readonly ghosts: THREE.Group[] = [new THREE.Group(), new THREE.Group()];
  private readonly ghostKeys = ['', ''];
  private readonly characters: THREE.Group[];
  private readonly candle: THREE.Group;
  private readonly flame: THREE.Mesh;
  private readonly smoke: THREE.Mesh[] = [];
  private readonly tvScreen: THREE.Mesh;
  private readonly glowRings: THREE.Mesh[] = [];
  private readonly arrows: THREE.Mesh[] = [];
  private readonly breakMarker: THREE.Group;
  private runVisuals: RunVisual[] = [];
  private starterGroup: THREE.Group | null = null;
  private overviewTarget = BASE_TARGET.clone();
  private resultTarget = BASE_TARGET.clone();
  private focus = BASE_TARGET.clone();
  private target = BASE_TARGET.clone();
  private zoom = 1;
  private viewWidth = 16;
  private viewHeight = 9.6;
  private smokeAge = -1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas);
    this.scene.background = new THREE.Color('#2b2233');
    this.scene.add(this.staticRoot, this.layoutRoot, this.goalRoot, this.runRoot, this.markers, ...this.ghosts);
    this.buildLights();
    this.buildRoom();
    this.tvScreen = this.buildTv();
    this.buildGrandpa();
    const candle = this.buildCandle();
    this.candle = candle.group;
    this.flame = candle.flame;
    this.characters = PLAYER_COLORS.map((c) => {
      const g = characterGroup(c);
      this.scene.add(g);
      return g;
    });
    this.breakMarker = this.buildBreakMarker();
    this.markers.add(this.breakMarker);
    this.resize();
    this.target.copy(this.overviewTarget);
  }

  private buildLights(): void {
    const hemi = new THREE.HemisphereLight('#fff4e6', '#6b5a7a', 1.15);
    const sun = new THREE.DirectionalLight('#fff1dc', 2.1);
    sun.position.set(5, 11, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera;
    s.left = -9;
    s.right = 9;
    s.top = 9;
    s.bottom = -9;
    s.near = 1;
    s.far = 40;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    this.scene.add(hemi, sun);
  }

  private buildRoom(): void {
    const { minX, maxX, minZ, maxZ, wallHeight } = ROOM;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX, 0.2, maxZ - minZ), solidMaterial('#d9b48a', 0.8));
    floor.position.set((minX + maxX) / 2, -0.1, (minZ + maxZ) / 2);
    floor.receiveShadow = true;
    const rug = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.01, 3), solidMaterial('#c97b6b', 0.95));
    rug.position.set(0, 0.006, 0.4);
    rug.receiveShadow = true;
    const walls = mergeGeometries([
      coloredBox(box3(minX - 0.15, 0, minZ - 0.15, maxX, wallHeight, minZ), '#f1e2cb'),
      coloredBox(box3(minX - 0.15, 0, minZ, minX, wallHeight, maxZ), '#e9d5b8'),
      coloredBox(box3(minX, 0, minZ, maxX, 0.12, minZ + 0.04), '#b98d62'),
      coloredBox(box3(minX, 0, minZ, minX + 0.04, 0.12, maxZ), '#b98d62'),
      coloredBox(box3(-0.9, 1.3, minZ, 0.9, 2.5, minZ + 0.03), '#ffffff'),
      coloredBox(box3(-0.8, 1.4, minZ + 0.01, 0.8, 2.4, minZ + 0.04), '#a9dcf5'),
      coloredBox(box3(minX, 1.5, -0.4, minX + 0.03, 2.3, 0.6), '#f7c873'),
    ]);
    const wallMesh = new THREE.Mesh(walls, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    wallMesh.receiveShadow = true;
    const furniture = mergeGeometries(FURNITURE.filter((f) => f.id !== 'tv').map((f) => coloredBox(f.box, f.color)));
    const furnitureMesh = new THREE.Mesh(furniture, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    furnitureMesh.castShadow = true;
    furnitureMesh.receiveShadow = true;
    this.staticRoot.add(floor, rug, wallMesh, furnitureMesh);
  }

  private buildTv(): THREE.Mesh {
    const tvDef = FURNITURE.find((f) => f.id === 'tv');
    if (!tvDef) throw new Error('tv');
    const tv = new THREE.Mesh(
      mergeGeometries([coloredBox(tvDef.box, tvDef.color), coloredBox(PROPS.tvButton.button, '#e63946')]),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }),
    );
    tv.castShadow = true;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.68), new THREE.MeshStandardMaterial({ color: '#15171c', emissive: '#000000', roughness: 0.3 }));
    screen.position.set(tvDef.box.max.x + 0.002, (tvDef.box.min.y + tvDef.box.max.y) / 2, (tvDef.box.min.z + tvDef.box.max.z) / 2);
    screen.rotation.y = Math.PI / 2;
    this.staticRoot.add(tv, screen);
    return screen;
  }

  private buildGrandpa(): void {
    const g = PROPS.grandpa;
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(g.radius, g.halfHeight * 2, 6, 14), solidMaterial('#8fb3d9', 0.7));
    body.position.set(g.center.x, g.center.y - 0.05, g.center.z);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), solidMaterial('#f2c9a0', 0.6));
    head.position.set(g.head.x - 0.05, g.head.y + 0.05, g.head.z);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.32, 14), solidMaterial('#d94848', 0.7));
    cap.position.set(g.head.x - 0.02, g.head.y + 0.3, g.head.z);
    cap.rotation.z = 0.5;
    const beard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.2), solidMaterial('#f5f1ea', 0.8));
    beard.position.set(g.head.x - 0.24, g.head.y - 0.02, g.head.z);
    for (const m of [body, head, cap, beard]) m.castShadow = true;
    group.add(body, head, cap, beard);
    this.staticRoot.add(group);
  }

  private buildCandle(): { group: THREE.Group; flame: THREE.Mesh } {
    const c = PROPS.candle;
    const group = new THREE.Group();
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(c.radius, c.radius, c.halfHeight * 2, 14), solidMaterial('#fff4d6', 0.5));
    wax.castShadow = true;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.045, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: '#ffb347', emissive: '#ff8c1a', emissiveIntensity: 2.4 }),
    );
    flame.position.y = c.halfHeight + 0.08;
    group.add(wax, flame);
    group.position.set(c.base.x, c.base.y + c.halfHeight, c.base.z);
    for (let i = 0; i < 4; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.05 + i * 0.012, 8, 6), new THREE.MeshBasicMaterial({ color: '#9a9aa6', transparent: true, opacity: 0 }));
      puff.visible = false;
      this.smoke.push(puff);
      this.staticRoot.add(puff);
    }
    this.scene.add(group);
    return { group, flame };
  }

  private buildBreakMarker(): THREE.Group {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 28), new THREE.MeshBasicMaterial({ color: '#e63946', side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 12), new THREE.MeshBasicMaterial({ color: '#e63946' }));
    cone.rotation.x = Math.PI;
    cone.position.y = 0.75;
    cone.name = 'cone';
    group.add(ring, cone);
    group.visible = false;
    return group;
  }

  setGoal(goal: GoalDef): void {
    this.goalRoot.clear();
    this.glowRings.length = 0;
    this.arrows.length = 0;
    for (const fx of goal.fixtures) {
      const geometry = fx.shape.type === 'wedge' ? wedgeGeometry(fx.shape.halfLength, fx.shape.halfWidth, fx.shape.height) : new THREE.BoxGeometry(1, 1, 1);
      const mesh = new THREE.Mesh(geometry, solidMaterial(fx.color, 0.5));
      placeGroup(mesh, { offset: vec(0, 0, 0) }, fx.position, fx.rot);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.goalRoot.add(mesh);
    }
    const def = PARTS[goal.starter.kind];
    this.starterGroup = solidGroup(def, def.color, goal.starter.position, goal.starter.rot);
    this.goalRoot.add(this.starterGroup);
    const targetPos =
      goal.target === 'candle' ? PROPS.candle.base : goal.target === 'grandpa' ? vec(PROPS.grandpa.center.x, 0.46, PROPS.grandpa.center.z) : vec(-4.12, 0.02, 1.5);
    for (const pos of [goal.starter.position, targetPos]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.5, 32), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, pos.y + 0.02, pos.z);
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 12), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
      arrow.rotation.x = Math.PI;
      arrow.position.set(pos.x, pos.y + 1.0, pos.z);
      arrow.userData.baseY = pos.y + 1.0;
      this.glowRings.push(ring);
      this.arrows.push(arrow);
      this.goalRoot.add(ring, arrow);
    }
  }

  setGlow(on: boolean, time: number): void {
    const pulse = 0.55 + 0.4 * Math.sin(time * 5);
    for (const r of this.glowRings) {
      r.visible = on;
      (r.material as THREE.MeshBasicMaterial).opacity = pulse;
    }
    for (const a of this.arrows) {
      a.visible = on;
      a.position.y = (a.userData.baseY as number) + 0.12 * Math.sin(time * 4);
    }
  }

  setLayout(layout: Layout): void {
    this.layoutRoot.clear();
    for (const p of layout.placements) {
      const def = PARTS[p.kind];
      this.layoutRoot.add(solidGroup(def, def.color, gridPosition(p.gx, p.gz, p.yMm), p.rot));
    }
    for (const b of layout.bodies) {
      this.layoutRoot.add(solidGroup(POSES[b.pose], PLAYER_COLORS[b.player], gridPosition(b.gx, b.gz, b.yMm), b.rot));
    }
  }

  setGhost(player: number, view: GhostView | null, color: string): void {
    const group = this.ghosts[player];
    if (!view || !view.kind) {
      group.visible = false;
      this.ghostKeys[player] = '';
      return;
    }
    const tint = view.state === 'place' ? color : view.state === 'pick' ? '#ffd23f' : '#e63946';
    const key = `${view.kind}:${tint}:${view.gx}:${view.gz}:${view.yMm}:${view.rot}`;
    group.visible = true;
    if (key === this.ghostKeys[player]) return;
    this.ghostKeys[player] = key;
    group.clear();
    const def = PARTS[view.kind];
    const origin = gridPosition(view.gx, view.gz, view.yMm);
    group.add(solidGroup(def, tint, origin, view.rot, ghostMaterial(tint)));
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(def.halfX * 2 + 0.12, def.halfZ * 2 + 0.12),
      new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
    );
    pad.rotation.x = -Math.PI / 2;
    const holder = new THREE.Group();
    holder.position.set(origin.x, origin.y + 0.015, origin.z);
    holder.rotation.y = (view.rot * Math.PI) / 12;
    holder.add(pad);
    group.add(holder);
  }

  setCharacters(views: CharacterView[]): void {
    this.characters.forEach((g, i) => {
      const v = views[i];
      g.visible = Boolean(v?.visible);
      if (!v) return;
      g.position.set(v.x, Math.max(0, v.bob), v.z);
      g.rotation.y = v.yaw;
    });
  }

  startRun(sim: RunSim): void {
    this.layoutRoot.visible = false;
    if (this.starterGroup) this.starterGroup.visible = false;
    this.runRoot.clear();
    this.runVisuals = [];
    for (const e of sim.entities) {
      if (e.role !== 'starter' && e.role !== 'part' && e.role !== 'body') continue;
      e.bodies.forEach((sb, i) => {
        if (!sb.def) return;
        const color = sb.def.role === 'ball' && e.bodies.length > 1 ? '#ff9f43' : e.color;
        const g = bodyGroup(sb.def, color);
        this.runRoot.add(g);
        this.runVisuals.push({ entity: e.index, body: i, group: g, blades: g.getObjectByName('blades') ?? null });
      });
    }
    this.syncRun(sim, 0);
  }

  syncRun(sim: RunSim, dt: number): void {
    for (const v of this.runVisuals) {
      const e = sim.entities[v.entity];
      const body = e.bodies[v.body].body;
      const t = body.translation();
      const r = body.rotation();
      v.group.position.set(t.x, t.y, t.z);
      v.group.quaternion.set(r.x, r.y, r.z, r.w);
      if (v.blades && e.deviceOn) v.blades.rotation.x += dt * 25;
    }
    const candleEntity = sim.entities.find((e) => e.key === 'candle');
    if (candleEntity) {
      const body = candleEntity.bodies[0].body;
      const t = body.translation();
      const r = body.rotation();
      this.candle.position.set(t.x, t.y, t.z);
      this.candle.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  stopRun(): void {
    this.runRoot.clear();
    this.runVisuals = [];
    this.layoutRoot.visible = true;
    if (this.starterGroup) this.starterGroup.visible = true;
    const c = PROPS.candle;
    this.candle.position.set(c.base.x, c.base.y + c.halfHeight, c.base.z);
    this.candle.quaternion.identity();
    this.setProps({ candle: false, grandpa: false, tv_button: false });
  }

  setProps(props: PropState): void {
    if (props.candle && this.flame.visible) this.smokeAge = 0;
    this.flame.visible = !props.candle;
    const m = this.tvScreen.material as THREE.MeshStandardMaterial;
    m.color.set(props.tv_button ? '#8fe3ff' : '#15171c');
    m.emissive.set(props.tv_button ? '#3fb8e0' : '#000000');
  }

  setBreakMarker(position: Vec3 | null): void {
    this.breakMarker.visible = Boolean(position);
    if (position) this.breakMarker.position.set(position.x, Math.max(0.02, position.y - 0.15), position.z);
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  setFocus(point: Vec3): void {
    this.focus.set(point.x, point.y, point.z);
  }

  update(dt: number, time: number): void {
    const desired =
      this.cameraMode === 'overview'
        ? this.overviewTarget
        : this.cameraMode === 'result'
          ? this.resultTarget
          : this.cameraMode === 'action'
            ? this.overviewTarget.clone().lerp(this.focus, 0.35)
            : this.focus;
    const desiredZoom = this.cameraMode === 'overview' ? 1 : this.cameraMode === 'result' ? 0.95 : this.cameraMode === 'action' ? 1.2 : 1.9;
    const k = 1 - Math.exp(-dt * 3.5);
    this.target.lerp(desired, k);
    this.zoom += (desiredZoom - this.zoom) * k;
    this.camera.position.copy(this.target).addScaledVector(CAMERA_DIR, 30);
    this.camera.lookAt(this.target);
    if (this.camera.zoom !== this.zoom) {
      this.camera.zoom = this.zoom;
      this.camera.updateProjectionMatrix();
    }
    this.flame.scale.setScalar(1 + 0.12 * Math.sin(time * 17));
    const cone = this.breakMarker.getObjectByName('cone');
    if (cone) cone.position.y = 0.75 + 0.1 * Math.sin(time * 5);
    if (this.smokeAge >= 0) {
      this.smokeAge += dt;
      const base = this.candle.position;
      this.smoke.forEach((p, i) => {
        const life = this.smokeAge - i * 0.15;
        p.visible = life > 0 && life < 1.6;
        p.position.set(base.x + 0.05 * Math.sin(life * 3 + i), base.y + 0.25 + life * 0.5, base.z);
        (p.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.55 - life * 0.35);
      });
      if (this.smokeAge > 2.5) this.smokeAge = -1;
    }
  }

  resize(): void {
    const canvas = this.renderer.domElement;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(width, height, false);
    }
    const aspect = width / height;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of ROOM_POINTS) {
      const d = new THREE.Vector3(p.x, p.y, p.z).sub(BASE_TARGET);
      const x = d.dot(SCREEN_RIGHT);
      const y = d.dot(SCREEN_UP);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    this.overviewTarget = BASE_TARGET.clone()
      .addScaledVector(SCREEN_RIGHT, (minX + maxX) / 2)
      .addScaledVector(SCREEN_UP, (minY + maxY) / 2);
    this.resultTarget = this.overviewTarget.clone().addScaledVector(SCREEN_RIGHT, 2.2);
    const fitWidth = maxX - minX + FIT_MARGIN * 2;
    const fitHeight = maxY - minY + FIT_MARGIN * 2;
    this.viewHeight = Math.max(fitHeight, fitWidth / aspect);
    this.viewWidth = this.viewHeight * aspect;
    this.camera.left = -this.viewWidth / 2;
    this.camera.right = this.viewWidth / 2;
    this.camera.top = this.viewHeight / 2;
    this.camera.bottom = -this.viewHeight / 2;
    this.camera.updateProjectionMatrix();
  }

  roomBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of ROOM_POINTS) {
      const s = this.project(p);
      minX = Math.min(minX, s.x);
      maxX = Math.max(maxX, s.x);
      minY = Math.min(minY, s.y);
      maxY = Math.max(maxY, s.y);
    }
    return { minX, maxX, minY, maxY };
  }

  project(point: Vec3): { x: number; y: number } {
    const v = new THREE.Vector3(point.x, point.y, point.z).project(this.camera);
    const canvas = this.renderer.domElement;
    return { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight };
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
