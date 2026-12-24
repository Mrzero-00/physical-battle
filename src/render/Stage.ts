// 거실 디오라마 장면 (카메라·조명·방·소품·배치·고스트·시작 물체의 길·캐릭터·이름표 위치·연출·작동 동기화)
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createRenderer } from '../core/Renderer';
import type { GoalDef, TargetProp } from '../sim/data/goals';
import { PARTS, POSES, type PartKind, type PoseKind } from '../sim/data/parts';
import { PROPS, ROOM } from '../sim/data/room';
import { gridPosition, type Layout } from '../sim/layout';
import { vec, type Quat, type Vec3 } from '../sim/math';
import type { PropState, RunSim } from '../sim/run';
import { CharacterRig, setFrozenFace, type Mood } from './character';
import { Effects } from './effects';
import { bodyGroup, cachedGeometry, fixtureGroup, ghostMaterial, mergePainted, paintedMaterial, partStyle, placeGroup, poseStyle, shownMouth, solidGroup, type FaceState } from './meshes';
import { CLIP_CARD, CLIP_SIZE, fitClip } from './clipOverlay';
import { LIGHT_COLORS, LIGHT_LEVELS, PART_COLORS, PLAYER_COLORS, SCENE_COLORS, STATUS_COLORS } from './palette';
import { buildPropNodes, candleDishGeometry, furniturePieces, roomShellGeometry, showProps, type PropNodes } from './room';

export type CameraMode = 'title' | 'overview' | 'action' | 'follow' | 'clip' | 'result';

export interface ScreenPoint {
  x: number;
  y: number;
}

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
  gameYaw: number;
  visible: boolean;
  frozen: boolean;
  interacted: boolean;
  aim: number | null;
  mood: Mood;
}

export interface ArtCharacter {
  visible: boolean;
  frozen: boolean;
  mood: Mood;
  squash: number;
  lift: number;
  blinks: number;
  eyesOpen: boolean;
  mouth: FaceState['mouth'] | null;
  faceCamera: number;
  faceMove: number;
  head: ScreenPoint | null;
}

export interface ArtState {
  background: string;
  characters: ArtCharacter[];
  props: { grandpa: 'sleep' | 'awake'; candle: 'lit' | 'out'; tv: 'off' | 'on' };
  fx: { confettiBursts: number; dustPuffs: number; active: number; capacity: number };
}

const CAMERA_DIR = new THREE.Vector3(1, 1.2, 1.3).normalize();
const CAMERA_YAW = Math.atan2(-CAMERA_DIR.z, CAMERA_DIR.x);
const BASE_TARGET = new THREE.Vector3(0, 0.55, -0.1);
const SCREEN_RIGHT = new THREE.Vector3(CAMERA_DIR.z, 0, -CAMERA_DIR.x).normalize();
const SCREEN_UP = new THREE.Vector3().crossVectors(SCREEN_RIGHT, CAMERA_DIR.clone().negate()).normalize();
const FIT_MARGIN = 0.35;
const IMPACT_GAP = 0.15;
const HOP_SECONDS = 0.7;
const FAN_SPIN = 25;
const RUN_HOP = 0.08;
const RUN_HOP_RATE = 16;
const MARKER_CONE = 0.75;
const MARKER_REACH = 0.35;
const MARKER_GAP = 0.3;
const MARKER_LABEL = 0.65;
const ACTION_FOLLOW = 0.35;
const ACTION_ZOOM = 0.2;
const TAG_HEIGHT = 1.2;
const WALKER_MARGIN = 0.5;
const RESULT_CARD_SPACE = 490;
const RESULT_MARGIN = 20;
const HELMET_DROP = 0.17;
const HELMET_ABOVE_EYES = 0.16;
const HEAD_RADIUS = 0.32;
const HEAD_ROOM = 1.5;
const GHOST_OPACITY = 0.6;
const DOT_OPACITY = 0.45;
const DOT_RADIUS = 0.05;
const ROOM_POINTS: Vec3[] = [
  vec(ROOM.minX - 0.15, ROOM.wallHeight, ROOM.minZ - 0.15),
  vec(ROOM.maxX, ROOM.wallHeight, ROOM.minZ - 0.15),
  vec(ROOM.minX - 0.15, ROOM.wallHeight, ROOM.maxZ),
  vec(ROOM.minX, -0.2, ROOM.minZ),
  vec(ROOM.maxX, -0.2, ROOM.minZ),
  vec(ROOM.minX, -0.2, ROOM.maxZ),
  vec(ROOM.maxX, -0.2, ROOM.maxZ),
];
const FLOOR_EDGE = {
  left: vec(ROOM.minX - 0.15, -0.2, ROOM.maxZ + 0.05),
  front: vec(ROOM.maxX + 0.05, -0.2, ROOM.maxZ + 0.05),
  right: vec(ROOM.maxX + 0.05, -0.2, ROOM.minZ - 0.15),
};
const TARGET_SPOTS: Record<TargetProp, Vec3> = {
  candle: PROPS.candle.base,
  grandpa: vec(PROPS.grandpa.center.x, 0.46, PROPS.grandpa.center.z),
  tv_button: vec(-4.12, 0.02, 1.5),
};

const TARGET_VIEWS: Record<TargetProp, Vec3[]> = {
  candle: [vec(PROPS.candle.base.x, 1.15, PROPS.candle.base.z), PROPS.candle.base],
  grandpa: [PROPS.grandpa.head, vec(PROPS.grandpa.head.x, 2.2, PROPS.grandpa.head.z), vec(PROPS.grandpa.center.x, 0.46, PROPS.grandpa.center.z)],
  tv_button: [vec(-4.15, 0.22, 1.5), vec(-4.8, 1.3, 0.9), vec(-4.8, 0.5, 2.1)],
};

interface RunVisual {
  entity: number;
  body: number;
  group: THREE.Object3D;
  blades: THREE.Object3D | null;
  hops: boolean;
}

const ghostMaterials = new Map<string, THREE.MeshStandardMaterial>();
const padMaterials = new Map<string, THREE.MeshBasicMaterial>();

function ghostMaterialFor(color: string): THREE.MeshStandardMaterial {
  let material = ghostMaterials.get(color);
  if (!material) {
    material = ghostMaterial(color);
    ghostMaterials.set(color, material);
  }
  return material;
}

function padMaterialFor(color: string): THREE.MeshBasicMaterial {
  let material = padMaterials.get(color);
  if (!material) {
    material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    padMaterials.set(color, material);
  }
  return material;
}

function clamp(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value));
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 100);
  cameraMode: CameraMode = 'title';

  private readonly effects = new Effects();
  private readonly layoutRoot = new THREE.Group();
  private readonly goalRoot = new THREE.Group();
  private readonly runRoot = new THREE.Group();
  private readonly ghosts = PLAYER_COLORS.map(() => new THREE.Group());
  private readonly ghostKeys = PLAYER_COLORS.map(() => '');
  private readonly rigs: CharacterRig[];
  private readonly nodes: PropNodes;
  private readonly glowRings: THREE.Mesh[] = [];
  private readonly arrows: THREE.Mesh[] = [];
  private readonly glowMaterial = new THREE.MeshBasicMaterial({ color: STATUS_COLORS.glow, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
  private readonly arrowMaterial = new THREE.MeshBasicMaterial({ color: STATUS_COLORS.glow });
  private readonly breakMarker: THREE.Group;
  private coneHeight = MARKER_CONE;
  private readonly lastImpact = new Map<number, number>();
  private views: CharacterView[] = [];
  private poses: (THREE.Object3D | null)[] = PLAYER_COLORS.map(() => null);
  private layoutPoses: (THREE.Object3D | null)[] = PLAYER_COLORS.map(() => null);
  private runVisuals: RunVisual[] = [];
  private starterGroup: THREE.Group | null = null;
  private pathBall: THREE.Group | null = null;
  private pathDots: THREE.InstancedMesh | null = null;
  private overviewTarget = BASE_TARGET.clone();
  private resultTarget = BASE_TARGET.clone();
  private focus = BASE_TARGET.clone();
  private target = BASE_TARGET.clone();
  private clipTarget = BASE_TARGET.clone();
  private resultZoom = 1;
  private clipZoom = 1;
  private zoom = 1;
  private clipping = false;
  private viewWidth = 16;
  private viewHeight = 9.6;
  private reduced = false;
  private clock = 0;
  private hopLeft = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas);
    this.scene.background = new THREE.Color(SCENE_COLORS.background);
    this.buildLights();
    const shell = new THREE.Mesh(roomShellGeometry(), paintedMaterial());
    shell.receiveShadow = true;
    const furniture = new THREE.Mesh(mergePainted(furniturePieces().map((p) => p.geometry)), paintedMaterial());
    furniture.castShadow = true;
    furniture.receiveShadow = true;
    const dish = new THREE.Mesh(candleDishGeometry(), paintedMaterial());
    dish.receiveShadow = true;
    this.nodes = buildPropNodes();
    this.breakMarker = this.buildBreakMarker();
    this.rigs = PLAYER_COLORS.map((color, i) => new CharacterRig(color, 11 + i * 18));
    for (const rig of this.rigs) rig.root.visible = false;
    this.scene.add(shell, furniture, dish, this.nodes.grandpa.root, this.nodes.candle.root, this.nodes.tv.root);
    this.scene.add(this.layoutRoot, this.goalRoot, this.runRoot, this.breakMarker, this.effects.group, ...this.ghosts, ...this.rigs.map((r) => r.root));
    this.resize();
    this.target.copy(this.resultTarget);
    this.zoom = this.resultZoom;
  }

  private buildLights(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const environment = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(environment, 0.04).texture;
    this.scene.environmentIntensity = LIGHT_LEVELS.environment;
    environment.dispose();
    pmrem.dispose();
    const hemi = new THREE.HemisphereLight(LIGHT_COLORS.sky, LIGHT_COLORS.ground, LIGHT_LEVELS.hemisphere);
    const sun = new THREE.DirectionalLight(LIGHT_COLORS.sun, LIGHT_LEVELS.sun);
    sun.position.set(-4, 12, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.intensity = LIGHT_LEVELS.shadow;
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
    const fill = new THREE.DirectionalLight(LIGHT_COLORS.fill, LIGHT_LEVELS.fill);
    fill.position.set(9, 5, 1);
    this.scene.add(hemi, sun, fill);
  }

  private buildBreakMarker(): THREE.Group {
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ color: STATUS_COLORS.reject, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 32), material);
    ring.rotation.x = -Math.PI / 2;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 16), material);
    cone.rotation.x = Math.PI;
    cone.position.y = MARKER_CONE;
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
      const group = fixtureGroup(fx.id, fx.shape);
      placeGroup(group, { offset: vec(0, 0, 0) }, fx.position, fx.rot);
      this.goalRoot.add(group);
    }
    this.starterGroup = solidGroup(PARTS[goal.starter.kind], partStyle(goal.starter.kind), goal.starter.position, goal.starter.rot);
    this.goalRoot.add(this.starterGroup);
    for (const spot of [goal.starter.position, TARGET_SPOTS[goal.target]]) {
      const ring = new THREE.Mesh(
        cachedGeometry('glow-ring', () => new THREE.RingGeometry(0.34, 0.5, 40)),
        this.glowMaterial,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(spot.x, spot.y + 0.03, spot.z);
      const arrow = new THREE.Mesh(
        cachedGeometry('glow-arrow', () => new THREE.ConeGeometry(0.13, 0.3, 16)),
        this.arrowMaterial,
      );
      arrow.rotation.x = Math.PI;
      arrow.position.set(spot.x, spot.y + 1, spot.z);
      arrow.userData.baseY = spot.y + 1;
      this.glowRings.push(ring);
      this.arrows.push(arrow);
      this.goalRoot.add(ring, arrow);
    }
  }

  setGlow(on: boolean): void {
    this.glowMaterial.opacity = 0.55 + 0.4 * Math.sin(this.clock * 5);
    for (const ring of this.glowRings) ring.visible = on;
    for (const arrow of this.arrows) {
      arrow.visible = on;
      arrow.position.y = (arrow.userData.baseY as number) + 0.12 * Math.sin(this.clock * 4);
    }
  }

  setLayout(layout: Layout): void {
    this.layoutRoot.clear();
    this.layoutPoses = PLAYER_COLORS.map(() => null);
    for (const p of layout.placements) this.layoutRoot.add(solidGroup(PARTS[p.kind], partStyle(p.kind), gridPosition(p.gx, p.gz, p.yMm), p.rot));
    for (const b of layout.bodies) {
      const group = solidGroup(POSES[b.pose], poseStyle(b.pose, b.player), gridPosition(b.gx, b.gz, b.yMm), b.rot);
      this.layoutPoses[b.player] = group;
      this.layoutRoot.add(group);
    }
    this.poses = [...this.layoutPoses];
  }

  setGhost(player: number, view: GhostView | null, color: string): void {
    const group = this.ghosts[player];
    if (!view || !view.kind) {
      group.visible = false;
      this.ghostKeys[player] = '';
      return;
    }
    const tint = view.state === 'place' ? color : view.state === 'pick' ? STATUS_COLORS.pick : STATUS_COLORS.reject;
    const key = `${view.kind}:${tint}:${view.gx}:${view.gz}:${view.yMm}:${view.rot}`;
    group.visible = true;
    if (key === this.ghostKeys[player]) return;
    this.ghostKeys[player] = key;
    group.clear();
    const def = PARTS[view.kind];
    const origin = gridPosition(view.gx, view.gz, view.yMm);
    const pad = new THREE.Mesh(
      cachedGeometry('ghost-pad', () => new THREE.PlaneGeometry(1, 1)),
      padMaterialFor(tint),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.scale.set(def.halfX * 2 + 0.12, def.halfZ * 2 + 0.12, 1);
    const holder = new THREE.Group();
    holder.position.set(origin.x, origin.y + 0.02, origin.z);
    holder.rotation.y = (view.rot * Math.PI) / 12;
    holder.add(pad);
    group.add(solidGroup(def, partStyle(view.kind), origin, view.rot, ghostMaterialFor(tint)), holder);
  }

  buildPath(kind: PartKind, dots: Vec3[]): void {
    const ball = bodyGroup(PARTS[kind].bodies[0], partStyle(kind));
    const faded = paintedMaterial().clone();
    faded.transparent = true;
    faded.opacity = GHOST_OPACITY;
    ball.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.material = faded;
      o.castShadow = false;
    });
    const color = new THREE.MeshBasicMaterial({ color: PART_COLORS[kind].main, transparent: true, opacity: DOT_OPACITY, depthWrite: false });
    const line = new THREE.InstancedMesh(new THREE.SphereGeometry(DOT_RADIUS, 10, 8), color, dots.length);
    dots.forEach(({ x, y, z }, i) => line.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, y, z)));
    this.pathBall = ball;
    this.pathDots = line;
    this.showPath(null, false);
    this.scene.add(ball, line);
  }

  showPath(at: { position: Vec3; rotation: Quat } | null, dots: boolean): void {
    if (!this.pathBall || !this.pathDots) return;
    this.pathDots.visible = dots;
    this.pathBall.visible = at !== null;
    if (!at) return;
    this.pathBall.position.set(at.position.x, at.position.y, at.position.z);
    this.pathBall.quaternion.set(at.rotation.x, at.rotation.y, at.rotation.z, at.rotation.w);
  }

  pathShown(): { path: 'loop' | 'line' | null; ghost: ScreenPoint | null } {
    const ghost = this.pathBall?.visible ? this.project(this.pathBall.position) : null;
    return { path: this.pathDots?.visible ? (ghost ? 'loop' : 'line') : null, ghost };
  }

  setCharacters(views: CharacterView[]): void {
    this.views = views;
  }

  startRun(sim: RunSim): void {
    this.layoutRoot.visible = false;
    if (this.starterGroup) this.starterGroup.visible = false;
    this.runRoot.clear();
    this.runVisuals = [];
    this.clearEffects();
    for (const e of sim.entities) {
      if (e.role !== 'starter' && e.role !== 'part' && e.role !== 'body') continue;
      const style = e.role === 'body' ? poseStyle(e.kind as PoseKind, e.player ?? 0) : partStyle(e.kind as PartKind);
      e.bodies.forEach((sb, i) => {
        if (!sb.def) return;
        const group = bodyGroup(sb.def, style);
        this.runRoot.add(group);
        this.runVisuals.push({ entity: e.index, body: i, group, blades: group.getObjectByName('blades') ?? null, hops: e.behavior === 'runner' });
        if (e.role === 'body' && e.player !== null) this.poses[e.player] = group;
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
      const hop = v.hops && sim.isRunning(e) && !this.reduced ? RUN_HOP * Math.abs(Math.sin(this.clock * RUN_HOP_RATE)) : 0;
      v.group.position.set(t.x, t.y + hop, t.z);
      v.group.quaternion.set(r.x, r.y, r.z, r.w);
      if (v.blades && sim.isRunning(e) && !this.reduced) v.blades.rotation.x += dt * FAN_SPIN;
    }
    const candle = sim.entities.find((e) => e.key === 'candle');
    if (candle) {
      const body = candle.bodies[0].body;
      const t = body.translation();
      const r = body.rotation();
      this.nodes.candle.root.position.set(t.x, t.y, t.z);
      this.nodes.candle.root.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  stopRun(): void {
    this.runRoot.clear();
    this.runVisuals = [];
    this.poses = [...this.layoutPoses];
    this.layoutRoot.visible = true;
    if (this.starterGroup) this.starterGroup.visible = true;
    const c = PROPS.candle;
    this.nodes.candle.root.position.set(c.base.x, c.base.y + c.halfHeight, c.base.z);
    this.nodes.candle.root.quaternion.identity();
    this.setProps({ candle: false, grandpa: false, tv_button: false });
    this.clearEffects();
  }

  setProps(props: PropState, quiet = false): void {
    const { candle, grandpa } = this.nodes;
    if (props.candle && candle.flame.visible && !quiet) this.effects.smoke(candle.flame.getWorldPosition(new THREE.Vector3()));
    if (!props.grandpa) this.hopLeft = 0;
    else if (grandpa.closed.visible && !quiet) this.hopLeft = HOP_SECONDS;
    showProps(this.nodes, props);
  }

  celebrate(position: Vec3): void {
    this.effects.burst(position);
  }

  impact(entity: number, position: Vec3, strength: number): void {
    const last = this.lastImpact.get(entity);
    if (last !== undefined && this.clock - last < IMPACT_GAP) return;
    this.lastImpact.set(entity, this.clock);
    this.effects.puff(position, strength);
  }

  breath(position: Vec3, yaw: number): void {
    this.effects.breath(position, yaw);
  }

  breakLabelPoint(): { x: number; y: number } | null {
    const { x, y, z } = this.breakMarker.position;
    return this.breakMarker.visible ? this.project(new THREE.Vector3(x, y + this.coneHeight + MARKER_LABEL, z)) : null;
  }

  clearEffects(): void {
    this.effects.clear();
    this.lastImpact.clear();
  }

  setReducedMotion(reduced: boolean): void {
    this.reduced = reduced;
    this.effects.enabled = !reduced;
    if (reduced) this.clearEffects();
  }

  setBreakMarker(position: Vec3 | null): void {
    this.breakMarker.visible = Boolean(position);
    if (!position) return;
    this.breakMarker.position.set(position.x, Math.max(0.03, position.y - 0.15), position.z);
    const near = this.runVisuals.filter((v) => Math.hypot(v.group.position.x - position.x, v.group.position.z - position.z) < MARKER_REACH);
    const top = Math.max(0, ...near.map((v) => new THREE.Box3().setFromObject(v.group).max.y));
    this.coneHeight = Math.max(MARKER_CONE, top - this.breakMarker.position.y + MARKER_GAP);
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  setFocus(point: Vec3): void {
    this.focus.set(point.x, point.y, point.z);
  }

  setClipping(on: boolean): void {
    this.clipping = on;
    this.resize();
  }

  frameClip(target: TargetProp, focus: Vec3, helpers: Vec3[]): void {
    const people = helpers.flatMap((p) => [p, vec(p.x, HEAD_ROOM, p.z)]);
    const flat = [...TARGET_VIEWS[target], focus, ...people].map((p) => {
      const d = new THREE.Vector3(p.x, p.y, p.z).sub(BASE_TARGET);
      return { x: d.dot(SCREEN_RIGHT), y: d.dot(SCREEN_UP) };
    });
    const { x, y, zoom } = fitClip(flat, this.size().height / this.viewHeight, helpers.length);
    this.clipTarget = BASE_TARGET.clone().addScaledVector(SCREEN_RIGHT, x).addScaledVector(SCREEN_UP, y);
    this.clipZoom = zoom;
  }

  targetPoint(target: TargetProp): ScreenPoint {
    return this.project(TARGET_VIEWS[target][0]);
  }

  settleCamera(): void {
    this.updateCamera(Infinity);
  }

  update(dt: number): void {
    this.clock += dt;
    this.updateCharacters(dt);
    this.updateProps(dt);
    this.effects.update(dt);
    this.updateCamera(this.reduced ? 1 : dt);
  }

  private updateCharacters(dt: number): void {
    this.rigs.forEach((rig, i) => {
      const view = this.views[i];
      rig.root.visible = Boolean(view?.visible && !view.frozen);
      if (!view) return;
      const pose = this.poses[i];
      if (pose && view.frozen) this.updatePose(pose, view.mood);
      if (!rig.root.visible) return;
      rig.root.position.set(view.x, 0, view.z);
      rig.update({ mood: view.mood, dt, moveYaw: view.gameYaw, cameraYaw: CAMERA_YAW, interacted: view.interacted, aim: view.aim, focus: this.focus, reduced: this.reduced });
    });
  }

  private updatePose(pose: THREE.Object3D, mood: Mood): void {
    const look = { y: 0, z: 0 };
    const eye = pose.getObjectByName('eyeL')?.parent;
    if (mood === 'watch' && eye && !this.reduced) {
      const d = eye.worldToLocal(this.focus.clone()).normalize();
      look.y = clamp(d.y * 0.04, 0.026);
      look.z = clamp(d.z * 0.04, 0.026);
    }
    setFrozenFace(pose, mood, look);
  }

  private updateProps(dt: number): void {
    const { grandpa, candle } = this.nodes;
    const still = this.reduced;
    const t = this.clock;
    this.hopLeft = Math.max(0, this.hopLeft - dt);
    const hop = 1 - this.hopLeft / HOP_SECONDS;
    grandpa.body.position.y = still || this.hopLeft === 0 ? 0 : Math.abs(Math.sin(hop * Math.PI * 2)) * 0.14 * (1 - hop);
    const breath = still || grandpa.open.visible ? 0 : Math.sin(t * 1.6);
    grandpa.body.scale.set(1 + breath * 0.012, 1 + breath * 0.018, 1 + breath * 0.012);
    grandpa.bubble.scale.setScalar(still ? 0.75 : 0.75 + 0.25 * Math.sin(t * 1.6));
    candle.flame.scale.set(1, still ? 1 : 1 + 0.14 * Math.sin(t * 15) + 0.06 * Math.sin(t * 23), 1);
    const cone = this.breakMarker.getObjectByName('cone');
    if (cone) cone.position.y = this.coneHeight + (still ? 0 : 0.1 * Math.sin(t * 5));
  }

  private actionShare(): number {
    const walkers = this.views.filter((v) => v.visible && !v.frozen).map((v) => new THREE.Vector3(v.x, TAG_HEIGHT, v.z));
    for (let share = 1; share > 0.05; share -= 0.1) {
      const target = this.overviewTarget.clone().lerp(this.focus, ACTION_FOLLOW * share);
      const zoom = 1 + ACTION_ZOOM * share;
      const halfWidth = this.viewWidth / 2 / zoom - WALKER_MARGIN;
      const halfHeight = this.viewHeight / 2 / zoom - WALKER_MARGIN;
      if (walkers.every((p) => Math.abs(p.clone().sub(target).dot(SCREEN_RIGHT)) <= halfWidth && Math.abs(p.clone().sub(target).dot(SCREEN_UP)) <= halfHeight)) return share;
    }
    return 0;
  }

  private updateCamera(dt: number): void {
    const share = this.cameraMode === 'action' ? this.actionShare() : 0;
    const besideCard = this.cameraMode === 'title' || this.cameraMode === 'result';
    const desired =
      this.cameraMode === 'overview'
        ? this.overviewTarget
        : besideCard
          ? this.resultTarget
          : this.cameraMode === 'action'
            ? this.overviewTarget.clone().lerp(this.focus, ACTION_FOLLOW * share)
            : this.cameraMode === 'clip'
              ? this.clipTarget
              : this.focus;
    const desiredZoom =
      this.cameraMode === 'overview' ? 1 : besideCard ? this.resultZoom : this.cameraMode === 'action' ? 1 + ACTION_ZOOM * share : this.cameraMode === 'clip' ? this.clipZoom : 1.9;
    const k = 1 - Math.exp(-dt * 3.5);
    this.target.lerp(desired, k);
    this.zoom += (desiredZoom - this.zoom) * k;
    this.camera.position.copy(this.target).addScaledVector(CAMERA_DIR, 30);
    this.camera.lookAt(this.target);
    if (this.camera.zoom !== this.zoom) {
      this.camera.zoom = this.zoom;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld(true);
  }

  private size(): { width: number; height: number } {
    const { clientWidth, clientHeight } = this.renderer.domElement;
    return this.clipping ? CLIP_SIZE : { width: Math.max(1, clientWidth), height: Math.max(1, clientHeight) };
  }

  resize(): void {
    const canvas = this.renderer.domElement;
    const { width, height } = this.size();
    const dpr = this.clipping ? 1 : Math.min(window.devicePixelRatio || 1, 2);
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
    const fitWidth = maxX - minX + FIT_MARGIN * 2;
    const fitHeight = maxY - minY + FIT_MARGIN * 2;
    this.viewHeight = Math.max(fitHeight, fitWidth / aspect);
    this.viewWidth = this.viewHeight * aspect;
    const pixels = height / this.viewHeight;
    const free = this.clipping ? CLIP_CARD.x : Math.max(width / 2, width - RESULT_CARD_SPACE);
    this.resultZoom = Math.min(1, (free - RESULT_MARGIN * 2) / ((maxX - minX) * pixels));
    this.resultTarget = this.overviewTarget.clone().addScaledVector(SCREEN_RIGHT, (width - free) / 2 / (pixels * this.resultZoom));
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

  floorEdge(): { left: ScreenPoint; front: ScreenPoint; right: ScreenPoint } {
    return { left: this.project(FLOOR_EDGE.left), front: this.project(FLOOR_EDGE.front), right: this.project(FLOOR_EDGE.right) };
  }

  tagPoint(player: number): ScreenPoint | null {
    const head = this.helmetCenter(player);
    if (!head) return null;
    const { x, y } = this.project(head);
    const pixels = (this.size().height / this.viewHeight) * this.zoom;
    return { x, y: y - HEAD_RADIUS * pixels };
  }

  private helmetCenter(player: number): Vec3 | null {
    const rig = this.rigs[player];
    if (rig.root.visible) return vec(rig.root.position.x, rig.tagHeight(this.clipping) - HELMET_DROP, rig.root.position.z);
    const view = this.views[player];
    const eye = view?.visible && view.frozen ? this.poses[player]?.getObjectByName('eyeL') : null;
    return eye?.parent ? eye.parent.localToWorld(new THREE.Vector3(0, eye.position.y + HELMET_ABOVE_EYES, 0)) : null;
  }

  project(point: Vec3): ScreenPoint {
    const v = new THREE.Vector3(point.x, point.y, point.z).project(this.camera);
    const { width, height } = this.size();
    return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
  }

  artState(): ArtState {
    const { grandpa, candle, tv } = this.nodes;
    return {
      background: `#${(this.scene.background as THREE.Color).getHexString()}`,
      characters: this.rigs.map((rig, i) => this.artCharacter(rig, i)),
      props: {
        grandpa: grandpa.open.visible ? 'awake' : 'sleep',
        candle: candle.flame.visible ? 'lit' : 'out',
        tv: tv.on.visible ? 'on' : 'off',
      },
      fx: { confettiBursts: this.effects.confettiBursts, dustPuffs: this.effects.dustPuffs, active: this.effects.active, capacity: this.effects.capacity },
    };
  }

  private artCharacter(rig: CharacterRig, i: number): ArtCharacter {
    const view = this.views[i];
    const visible = rig.root.visible;
    const frozen = Boolean(view?.visible && view.frozen);
    const body = frozen ? this.poses[i] : rig.root;
    const dir = rig.direction();
    let head: Vec3 | null = null;
    if (visible) head = vec(rig.root.position.x, rig.headHeight(), rig.root.position.z);
    else if (frozen) head = this.poses[i]?.getObjectByName('eyeL')?.getWorldPosition(new THREE.Vector3()) ?? null;
    return {
      visible,
      frozen,
      mood: view?.mood ?? 'idle',
      squash: visible ? rig.squash : 1,
      lift: visible ? rig.lift : 0,
      blinks: rig.blinks,
      eyesOpen: visible ? rig.eyesOpen : true,
      mouth: body ? shownMouth(body) : null,
      faceCamera: dir.x * Math.cos(CAMERA_YAW) - dir.z * Math.sin(CAMERA_YAW),
      faceMove: view ? dir.x * Math.cos(view.gameYaw) - dir.z * Math.sin(view.gameYaw) : 1,
      head: head ? this.project(head) : null,
    };
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
