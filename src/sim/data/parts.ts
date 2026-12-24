// 부품·몸 포즈 정의 데이터 (모양·물성·동작 키·쌓기 면)
import { cosStep, sinStep, type Vec3, vec } from '../math';

export type PartKind =
  | 'bowling_ball'
  | 'ping_pong_ball'
  | 'domino_set'
  | 'ramp'
  | 'plank'
  | 'book'
  | 'seesaw'
  | 'spring_pad'
  | 'fan'
  | 'toy_car'
  | 'squeaky_duck'
  | 'cat';

export type PoseKind = 'pillar' | 'slope' | 'bumper' | 'curl';

export type Behavior = 'blower' | 'motor' | 'launcher' | 'squeaker' | 'runner';

export type ShapeDef =
  | { type: 'box'; half: Vec3; offset?: Vec3 }
  | { type: 'ball'; radius: number; offset?: Vec3 }
  | { type: 'cylinder'; radius: number; halfHeight: number; offset?: Vec3 }
  | { type: 'wedge'; halfLength: number; halfWidth: number; height: number; offset?: Vec3 };

export interface BodyDef {
  role: string;
  motion: 'dynamic' | 'fixed';
  offset: Vec3;
  roll?: number;
  shapes: ShapeDef[];
  density: number;
  friction: number;
  restitution: number;
  ccd?: boolean;
  upright?: boolean;
}

export interface SensorDef {
  role: 'switch' | 'pad';
  body: number;
  shape: ShapeDef;
}

export interface JointDef {
  bodyA: number;
  bodyB: number;
  anchorA: Vec3;
  anchorB: Vec3;
  axis: Vec3;
}

export interface SurfaceDef {
  halfX: number;
  halfZ: number;
  top: number;
}

export interface LaunchDef {
  forward: number;
  up: number;
  times: number;
}

export interface SolidDef {
  label: string;
  icon: string;
  color: string;
  halfX: number;
  halfZ: number;
  height: number;
  surface: SurfaceDef | null;
  bodies: BodyDef[];
  sensors: SensorDef[];
  joints: JointDef[];
  behavior: Behavior | null;
  launch?: LaunchDef;
}

export interface PartDef extends SolidDef {
  kind: PartKind;
}

export interface PoseDef extends SolidDef {
  pose: PoseKind;
}

export const WIND = {
  origin: vec(0.25, 0.78, 0),
  range: 3.5,
  cosHalfAngle: 0.9,
  impulse: 0.0045,
  seconds: 6,
  ticksToBlowOut: 20,
};

export const LAUNCH = { cooldownTicks: 30, pushTicks: 18 };
export const MOTOR = { speed: 1.6, seconds: 4 };
export const SQUEAK_COOLDOWN = 30;
export const RUNNER = { speed: 2.5, seconds: 1.5, restTicks: 30, squeakRange: 3.0, crashRange: 2.0, crashSpeed: 3.0 };
export const RUN_SECONDS: Partial<Record<Behavior, number>> = { blower: WIND.seconds, motor: MOTOR.seconds, runner: RUNNER.seconds };
export const DEVICE_BEHAVIORS: Behavior[] = ['blower', 'motor', 'launcher', 'squeaker'];

const COS15 = cosStep(2);
const SIN15 = sinStep(2);
const PIVOT_Y = 0.24;
const CUP_X = -0.62;
const CUP_Y = 0.135;
const seesawBall = vec(CUP_X * COS15 - CUP_Y * SIN15, PIVOT_Y + CUP_X * SIN15 + CUP_Y * COS15, 0);

function dominoBody(x: number): BodyDef {
  return {
    role: 'domino',
    motion: 'dynamic',
    offset: vec(x, 0.3, 0),
    shapes: [{ type: 'box', half: vec(0.06, 0.3, 0.15) }],
    density: 100,
    friction: 0.45,
    restitution: 0.05,
  };
}

function ball(radius: number, density: number, friction: number, restitution: number): BodyDef {
  return {
    role: 'ball',
    motion: 'dynamic',
    offset: vec(0, radius, 0),
    shapes: [{ type: 'ball', radius }],
    density,
    friction,
    restitution,
    ccd: true,
  };
}

export const PART_ORDER: PartKind[] = [
  'bowling_ball',
  'ping_pong_ball',
  'domino_set',
  'ramp',
  'plank',
  'book',
  'seesaw',
  'spring_pad',
  'fan',
  'toy_car',
  'squeaky_duck',
  'cat',
];

export const PARTS: Record<PartKind, PartDef> = {
  bowling_ball: {
    kind: 'bowling_ball',
    label: '볼링공',
    icon: '🎳',
    color: '#3d4a8f',
    halfX: 0.2,
    halfZ: 0.2,
    height: 0.4,
    surface: null,
    bodies: [ball(0.2, 180, 0.35, 0.08)],
    sensors: [],
    joints: [],
    behavior: null,
  },
  ping_pong_ball: {
    kind: 'ping_pong_ball',
    label: '탁구공',
    icon: '🏓',
    color: '#ff9f43',
    halfX: 0.1,
    halfZ: 0.1,
    height: 0.2,
    surface: null,
    bodies: [ball(0.1, 12, 0.3, 0.75)],
    sensors: [],
    joints: [],
    behavior: null,
  },
  domino_set: {
    kind: 'domino_set',
    label: '도미노 5개',
    icon: '🁢',
    color: '#f6f1e7',
    halfX: 0.76,
    halfZ: 0.15,
    height: 0.6,
    surface: null,
    bodies: [-0.7, -0.35, 0, 0.35, 0.7].map(dominoBody),
    sensors: [],
    joints: [],
    behavior: null,
  },
  ramp: {
    kind: 'ramp',
    label: '경사로',
    icon: '📐',
    color: '#e0a85a',
    halfX: 0.75,
    halfZ: 0.25,
    height: 0.75,
    surface: null,
    bodies: [
      {
        role: 'ramp',
        motion: 'fixed',
        offset: vec(0, 0, 0),
        shapes: [{ type: 'wedge', halfLength: 0.75, halfWidth: 0.25, height: 0.75 }],
        density: 1,
        friction: 0.35,
        restitution: 0.05,
      },
    ],
    sensors: [],
    joints: [],
    behavior: null,
  },
  plank: {
    kind: 'plank',
    label: '판자 벽',
    icon: '🪵',
    color: '#b9824f',
    halfX: 0.75,
    halfZ: 0.05,
    height: 0.4,
    surface: null,
    bodies: [
      {
        role: 'plank',
        motion: 'fixed',
        offset: vec(0, 0.2, 0),
        shapes: [{ type: 'box', half: vec(0.75, 0.2, 0.04) }],
        density: 1,
        friction: 0.05,
        restitution: 0.2,
      },
    ],
    sensors: [],
    joints: [],
    behavior: null,
  },
  book: {
    kind: 'book',
    label: '책',
    icon: '📕',
    color: '#d9534f',
    halfX: 0.18,
    halfZ: 0.13,
    height: 0.08,
    surface: { halfX: 0.18, halfZ: 0.13, top: 0.08 },
    bodies: [
      {
        role: 'book',
        motion: 'dynamic',
        offset: vec(0, 0.04, 0),
        shapes: [{ type: 'box', half: vec(0.18, 0.04, 0.13) }],
        density: 130,
        friction: 0.6,
        restitution: 0.05,
      },
    ],
    sensors: [],
    joints: [],
    behavior: null,
  },
  seesaw: {
    kind: 'seesaw',
    label: '시소 투석기',
    icon: '⚖️',
    color: '#7bc47f',
    halfX: 0.85,
    halfZ: 0.16,
    height: 0.5,
    surface: null,
    bodies: [
      {
        role: 'base',
        motion: 'fixed',
        offset: vec(0, 0.09, 0),
        shapes: [{ type: 'box', half: vec(0.04, 0.09, 0.12) }],
        density: 1,
        friction: 0.5,
        restitution: 0.05,
      },
      {
        role: 'beam',
        motion: 'dynamic',
        offset: vec(0, PIVOT_Y, 0),
        roll: 1,
        shapes: [
          { type: 'box', half: vec(0.8, 0.03, 0.15) },
          { type: 'box', half: vec(0.02, 0.06, 0.15), offset: vec(-0.78, 0.09, 0) },
        ],
        density: 100,
        friction: 0.5,
        restitution: 0.05,
      },
      { ...ball(0.1, 12, 0.3, 0.6), offset: seesawBall },
    ],
    sensors: [],
    joints: [{ bodyA: 0, bodyB: 1, anchorA: vec(0, PIVOT_Y - 0.09, 0), anchorB: vec(0, 0, 0), axis: vec(0, 0, 1) }],
    behavior: null,
  },
  spring_pad: {
    kind: 'spring_pad',
    label: '스프링 발판',
    icon: '🌀',
    color: '#e84a5f',
    halfX: 0.26,
    halfZ: 0.26,
    height: 0.12,
    surface: { halfX: 0.25, halfZ: 0.25, top: 0.12 },
    bodies: [
      {
        role: 'pad',
        motion: 'fixed',
        offset: vec(0, 0.06, 0),
        shapes: [{ type: 'box', half: vec(0.25, 0.06, 0.25) }],
        density: 1,
        friction: 0.6,
        restitution: 0.1,
      },
    ],
    sensors: [{ role: 'pad', body: 0, shape: { type: 'box', half: vec(0.3, 0.12, 0.3), offset: vec(0, 0.15, 0) } }],
    joints: [],
    behavior: 'launcher',
    launch: { forward: 2.0, up: 6.5, times: Infinity },
  },
  fan: {
    kind: 'fan',
    label: '선풍기',
    icon: '🌬️',
    color: '#5fb3d9',
    halfX: 0.4,
    halfZ: 0.22,
    height: 1.0,
    surface: null,
    bodies: [
      {
        role: 'housing',
        motion: 'fixed',
        offset: vec(0.15, 0, 0),
        shapes: [
          { type: 'box', half: vec(0.2, 0.04, 0.2), offset: vec(0, 0.04, 0) },
          { type: 'box', half: vec(0.035, 0.3, 0.035), offset: vec(0, 0.38, 0) },
          { type: 'box', half: vec(0.08, 0.2, 0.2), offset: vec(0, 0.78, 0) },
        ],
        density: 1,
        friction: 0.5,
        restitution: 0.1,
      },
    ],
    sensors: [{ role: 'switch', body: 0, shape: { type: 'box', half: vec(0.15, 0.15, 0.2), offset: vec(-0.38, 0.15, 0) } }],
    joints: [],
    behavior: 'blower',
  },
  toy_car: {
    kind: 'toy_car',
    label: '장난감 자동차',
    icon: '🚗',
    color: '#f2c14e',
    halfX: 0.27,
    halfZ: 0.16,
    height: 0.2,
    surface: null,
    bodies: [
      {
        role: 'car',
        motion: 'dynamic',
        offset: vec(0, 0.08, 0),
        shapes: [{ type: 'box', half: vec(0.25, 0.08, 0.14) }],
        density: 67,
        friction: 0.2,
        restitution: 0.1,
      },
    ],
    sensors: [],
    joints: [],
    behavior: 'motor',
  },
  squeaky_duck: {
    kind: 'squeaky_duck',
    label: '삑 오리',
    icon: '🐤',
    color: '#ffd23f',
    halfX: 0.14,
    halfZ: 0.14,
    height: 0.3,
    surface: null,
    bodies: [
      {
        role: 'duck',
        motion: 'dynamic',
        offset: vec(0, 0.13, 0),
        shapes: [{ type: 'ball', radius: 0.13 }],
        density: 30,
        friction: 0.5,
        restitution: 0.3,
      },
    ],
    sensors: [],
    joints: [],
    behavior: 'squeaker',
  },
  cat: {
    kind: 'cat',
    label: '고양이',
    icon: '🐈',
    color: '#e05a00',
    halfX: 0.17,
    halfZ: 0.17,
    height: 0.28,
    surface: null,
    bodies: [
      {
        role: 'cat',
        motion: 'dynamic',
        offset: vec(0, 0.14, 0),
        shapes: [{ type: 'cylinder', radius: 0.17, halfHeight: 0.14 }],
        density: 118,
        friction: 0.4,
        restitution: 0.05,
        upright: true,
      },
    ],
    sensors: [],
    joints: [],
    behavior: 'runner',
  },
};

export const POSE_ORDER: PoseKind[] = ['pillar', 'slope', 'bumper', 'curl'];

export const POSES: Record<PoseKind, PoseDef> = {
  pillar: {
    pose: 'pillar',
    label: '기둥 몸',
    icon: '🧍',
    color: '#ff7a5c',
    halfX: 0.24,
    halfZ: 0.2,
    height: 1.2,
    surface: null,
    bodies: [
      {
        role: 'body',
        motion: 'dynamic',
        offset: vec(0, 0.6, 0),
        shapes: [
          { type: 'box', half: vec(0.08, 0.05, 0.1), offset: vec(0, -0.55, 0) },
          { type: 'box', half: vec(0.22, 0.55, 0.18), offset: vec(0, 0.05, 0) },
        ],
        density: 12,
        friction: 0.3,
        restitution: 0.05,
      },
    ],
    sensors: [],
    joints: [],
    behavior: null,
  },
  slope: {
    pose: 'slope',
    label: '경사 몸',
    icon: '🛝',
    color: '#ff7a5c',
    halfX: 0.6,
    halfZ: 0.23,
    height: 0.55,
    surface: null,
    bodies: [
      {
        role: 'body',
        motion: 'fixed',
        offset: vec(0, 0, 0),
        shapes: [{ type: 'wedge', halfLength: 0.6, halfWidth: 0.22, height: 0.55 }],
        density: 1,
        friction: 0.35,
        restitution: 0.05,
      },
    ],
    sensors: [],
    joints: [],
    behavior: null,
  },
  bumper: {
    pose: 'bumper',
    label: '배치기 몸',
    icon: '🤸',
    color: '#ff7a5c',
    halfX: 0.16,
    halfZ: 0.6,
    height: 1.1,
    surface: null,
    bodies: [
      {
        role: 'body',
        motion: 'fixed',
        offset: vec(0, 0.55, 0),
        shapes: [{ type: 'box', half: vec(0.14, 0.55, 0.6) }],
        density: 1,
        friction: 0.3,
        restitution: 0.2,
      },
    ],
    sensors: [{ role: 'pad', body: 0, shape: { type: 'box', half: vec(0.15, 0.5, 0.55), offset: vec(0.29, 0, 0) } }],
    joints: [],
    behavior: 'launcher',
    launch: { forward: 3.0, up: 1.5, times: 3 },
  },
  curl: {
    pose: 'curl',
    label: '공 몸',
    icon: '🏐',
    color: '#ff7a5c',
    halfX: 0.34,
    halfZ: 0.34,
    height: 0.68,
    surface: null,
    bodies: [{ ...ball(0.34, 16, 0.5, 0.3), role: 'body' }],
    sensors: [],
    joints: [],
    behavior: null,
  },
};

export function partOrderIndex(kind: PartKind): number {
  return PART_ORDER.indexOf(kind);
}
