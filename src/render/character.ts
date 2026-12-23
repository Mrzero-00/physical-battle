// 콩 캐릭터 (모델·표정·기분별 움직임, 깜빡임, 표시 방향)
import * as THREE from 'three';
import { createSeededRandom } from '../utils/random';
import { addFace, cachedGeometry, helmetGeometry, mergePainted, painted, paintedMaterial, placed, setFace, solidMaterial, surfacePatch, type FaceState, type Surface } from './meshes';
import { FACE_COLORS } from './palette';

export type Mood = 'idle' | 'walk' | 'watch' | 'cheer' | 'slump';

export interface CharacterInput {
  mood: Mood;
  dt: number;
  moveYaw: number;
  cameraYaw: number;
  interacted: boolean;
  focus: { x: number; y: number; z: number } | null;
  reduced: boolean;
}

const BODY_BOTTOM = 0.1;
const BODY_HEIGHT = 0.88;
const BODY_RADIUS = 0.282;
const BODY_POWER = 2.35;
const SHOULDER_Y = 0.42;
const HELMET_Y = 0.71;
const TURN_FAST = 18;
const TURN_IDLE = 9;
const IDLE_DELAY = 0.8;
const BLINK_SECONDS = 0.13;
const WATCH_TURN = 0.65;

export function beanRadius(y: number): number {
  const u = Math.max(-1, Math.min(1, (2 * y) / BODY_HEIGHT - 1));
  return BODY_RADIUS * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), BODY_POWER)), 1 / BODY_POWER) * (1 - 0.07 * u);
}

const beanSurface: Surface = (y, arc) => {
  const r = beanRadius(y);
  const angle = arc / BODY_RADIUS;
  return new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
};

function bodyGeometry(): THREE.BufferGeometry {
  return cachedGeometry('bean-body', () => {
    const points: THREE.Vector2[] = [];
    const n = 36;
    for (let i = 0; i <= n; i++) {
      const y = ((1 - Math.cos((i / n) * Math.PI)) / 2) * BODY_HEIGHT;
      points.push(new THREE.Vector2(Math.max(0.0001, beanRadius(y)), y));
    }
    return new THREE.LatheGeometry(points, 40);
  });
}

export function characterGroup(color: string): THREE.Group {
  const root = new THREE.Group();
  root.name = 'character';
  const bounce = new THREE.Group();
  bounce.name = 'bounce';
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.y = BODY_BOTTOM;
  bounce.add(torso);
  root.add(bounce);
  const material = solidMaterial(color, 0.4);
  const body = new THREE.Mesh(bodyGeometry(), material);
  body.name = 'body';
  body.castShadow = true;
  body.receiveShadow = true;
  torso.add(body);
  const belly = new THREE.Mesh(
    cachedGeometry('bean-belly', () => painted(surfacePatch(beanSurface, 0.23, 0, 0.15, 0.15), FACE_COLORS.belly)),
    paintedMaterial(),
  );
  belly.receiveShadow = true;
  const helmet = new THREE.Mesh(
    cachedGeometry('bean-helmet', () => placed(helmetGeometry(0.256, BODY_HEIGHT - HELMET_Y + 0.018, 0.034), { y: HELMET_Y })),
    paintedMaterial(),
  );
  helmet.name = 'helmet';
  helmet.castShadow = true;
  torso.add(belly, helmet);
  addFace(torso, { key: 'bean', surface: beanSurface, skin: color, y: 0.55, spread: 0.106, eye: 0.094, cheekY: 0.41, cheekSpread: 0.2, mouthY: 0.415, mouthSize: 0.044 });
  for (const [side, suffix] of [[-1, 'L'], [1, 'R']] as const) {
    const arm = new THREE.Group();
    arm.name = `arm${suffix}`;
    arm.position.set(0.01, SHOULDER_Y, side * (beanRadius(SHOULDER_Y) - 0.015));
    const armMesh = new THREE.Mesh(
      cachedGeometry(`bean-arm:${color}`, () =>
        mergePainted([
          painted(placed(new THREE.CapsuleGeometry(0.042, 0.12, 6, 14), { y: -0.09 }), color),
          painted(placed(new THREE.SphereGeometry(0.055, 16, 12), { y: -0.185 }), FACE_COLORS.hand),
        ]),
      ),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }),
    );
    armMesh.castShadow = true;
    arm.add(armMesh);
    torso.add(arm);
    const leg = new THREE.Group();
    leg.name = `leg${suffix}`;
    leg.position.set(0, 0.12, side * 0.1);
    const legMesh = new THREE.Mesh(
      cachedGeometry(`bean-leg:${color}`, () =>
        mergePainted([
          painted(placed(new THREE.CapsuleGeometry(0.058, 0.04, 4, 14), { y: -0.04 }), color),
          painted(placed(new THREE.SphereGeometry(1, 16, 12), { x: 0.025, y: -0.0735, sx: 0.1, sy: 0.0465, sz: 0.075 }), FACE_COLORS.shoe),
        ]),
      ),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }),
    );
    legMesh.castShadow = true;
    leg.add(legMesh);
    bounce.add(leg);
  }
  const ring = new THREE.Mesh(cachedGeometry('bean-ring', () => new THREE.RingGeometry(0.31, 0.36, 48)), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  ring.name = 'ring';
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.024;
  root.add(ring);
  return root;
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export class CharacterRig {
  readonly root: THREE.Group;
  mood: Mood = 'idle';
  squash = 1;
  lift = 0;
  blinks = 0;
  eyesOpen = true;
  yaw = 0;

  private readonly bounce: THREE.Object3D;
  private readonly torso: THREE.Object3D;
  private readonly arms: THREE.Object3D[];
  private readonly legs: THREE.Object3D[];
  private readonly random: () => number;
  private time = 0;
  private phase = 0;
  private idleTime = 0;
  private nextBlink: number;
  private blinkLeft = 0;
  private started = false;

  constructor(color: string, seed: number) {
    this.root = characterGroup(color);
    const find = (name: string) => {
      const node = this.root.getObjectByName(name);
      if (!node) throw new Error(`missing ${name}`);
      return node;
    };
    this.bounce = find('bounce');
    this.torso = find('torso');
    this.arms = [find('armL'), find('armR')];
    this.legs = [find('legL'), find('legR')];
    this.random = createSeededRandom(seed);
    this.nextBlink = 1.2 + this.random() * 2.5;
  }

  reset(yaw: number): void {
    this.yaw = yaw;
    this.idleTime = 0;
    this.started = true;
  }

  update(input: CharacterInput): void {
    const { mood, dt, reduced } = input;
    if (!this.started) this.reset(input.cameraYaw);
    if (mood !== this.mood) {
      this.mood = mood;
      this.phase = 0;
      this.idleTime = 0;
    }
    if (!reduced) this.time += dt;
    this.updateYaw(input);
    const face: FaceState = { mouth: 'smile', eyes: 'open', look: { y: 0, z: 0 } };
    let squash = 1;
    let lift = 0;
    const armX = [0.25, -0.25];
    const armZ = [0, 0];
    const legZ = [0, 0];
    const legY = [0.12, 0.12];
    let lean = 0;

    if (mood === 'walk') {
      if (!reduced) this.phase += dt * 11;
      const s = Math.sin(this.phase);
      const up = Math.abs(s);
      squash = 0.92 + 0.13 * up;
      lift = 0.075 * up;
      armZ[0] = s * 0.9;
      armZ[1] = -s * 0.9;
      legZ[0] = s * 0.75;
      legZ[1] = -s * 0.75;
      legY[0] += Math.max(0, s) * 0.05;
      legY[1] += Math.max(0, -s) * 0.05;
      face.mouth = up > 0.6 ? 'open' : 'smile';
      const turn = wrap(input.moveYaw - this.yaw);
      face.look.z = Math.max(-0.03, Math.min(0.03, -turn * 0.06));
    } else if (mood === 'watch') {
      const hop = Math.abs(Math.sin(this.time * 4.2));
      lift = 0.02 * hop;
      squash = 1 + 0.02 * (hop - 0.5);
      armX[0] = 0.4;
      armX[1] = -0.4;
      if (input.focus) {
        const dx = input.focus.x - this.root.position.x;
        const dy = input.focus.y - 0.7;
        const dz = input.focus.z - this.root.position.z;
        const d = Math.max(0.5, Math.sqrt(dx * dx + dy * dy + dz * dz));
        const c = Math.cos(this.yaw);
        const s = Math.sin(this.yaw);
        const localZ = (s * dx + c * dz) / d;
        face.look = { y: Math.max(-0.03, Math.min(0.03, (dy / d) * 0.05)), z: Math.max(-0.035, Math.min(0.035, localZ * 0.05)) };
      }
    } else if (mood === 'cheer') {
      const j = Math.abs(Math.sin(this.time * 5.2));
      lift = 0.24 * j;
      squash = 0.95 + 0.12 * j;
      armX[0] = 2.5 + 0.25 * Math.sin(this.time * 13);
      armX[1] = -2.5 - 0.25 * Math.sin(this.time * 13);
      face.mouth = 'open';
      face.eyes = 'happy';
    } else if (mood === 'slump') {
      squash = 0.86;
      lean = -0.2;
      armX[0] = 0.08;
      armX[1] = -0.08;
      armZ[0] = 0.35;
      armZ[1] = 0.35;
      face.mouth = 'sad';
      face.eyes = 'sad';
      face.look.y = -0.022;
    } else {
      const breathe = Math.sin(this.time * 2.3);
      squash = 1 + 0.015 * breathe;
      armX[0] = 0.25 + 0.03 * breathe;
      armX[1] = -0.25 - 0.03 * breathe;
    }

    if (reduced) {
      squash = 1;
      lift = 0;
      armZ[0] = armZ[1] = legZ[0] = legZ[1] = 0;
      legY[0] = legY[1] = 0.12;
      lean = 0;
      this.blinkLeft = 0;
    } else {
      this.updateBlink(dt);
    }
    this.eyesOpen = this.blinkLeft <= 0;
    if (!this.eyesOpen && face.eyes !== 'happy') face.eyes = 'shut';
    this.squash = squash;
    this.lift = lift;

    this.root.rotation.y = this.yaw;
    this.bounce.position.y = lift;
    this.torso.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    this.torso.rotation.set(0, 0, lean);
    this.torso.position.y = BODY_BOTTOM;
    for (let i = 0; i < 2; i++) {
      this.arms[i].rotation.set(armX[i], 0, armZ[i]);
      this.legs[i].rotation.set(0, 0, legZ[i]);
      this.legs[i].position.y = legY[i];
    }
    setFace(this.torso, face);
  }

  headHeight(): number {
    return this.lift + BODY_BOTTOM + BODY_HEIGHT * this.squash;
  }

  direction(): { x: number; z: number } {
    return { x: Math.cos(this.yaw), z: -Math.sin(this.yaw) };
  }

  private updateYaw(input: CharacterInput): void {
    const moving = input.mood === 'walk' || input.interacted;
    if (moving) this.idleTime = 0;
    else this.idleTime += input.dt;
    let desired = this.yaw;
    let rate = TURN_FAST;
    if (moving) desired = input.moveYaw;
    else if (input.mood === 'watch' && input.focus) {
      const toFocus = Math.atan2(-(input.focus.z - this.root.position.z), input.focus.x - this.root.position.x);
      desired = input.cameraYaw + Math.max(-WATCH_TURN, Math.min(WATCH_TURN, wrap(toFocus - input.cameraYaw)));
      rate = TURN_IDLE;
    } else if (input.mood === 'cheer' || input.mood === 'slump' || this.idleTime > IDLE_DELAY) {
      desired = input.cameraYaw;
      rate = TURN_IDLE;
    }
    if (input.reduced) {
      this.yaw = desired;
      return;
    }
    const diff = wrap(desired - this.yaw);
    this.yaw = wrap(this.yaw + diff * (1 - Math.exp(-input.dt * rate)));
  }

  private updateBlink(dt: number): void {
    if (this.blinkLeft > 0) {
      this.blinkLeft -= dt;
      return;
    }
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blinkLeft = BLINK_SECONDS;
      this.blinks += 1;
      this.nextBlink = 2 + this.random() * 3;
    }
  }
}
