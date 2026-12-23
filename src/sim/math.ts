// 시뮬레이션 벡터·15° 단위 회전 상수표 (런타임 삼각함수 없음)
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const GRID = 0.25;
export const ROT_STEPS = 24;

const COS_7_5 = [
  1, 0.9914448613738104, 0.9659258262890683, 0.9238795325112867, 0.8660254037844386, 0.7933533402912352,
  0.7071067811865476, 0.6087614290087207, 0.5, 0.3826834323650898, 0.25881904510252074, 0.13052619222005157, 0,
];

export function cosStep(j: number): number {
  const m = ((j % 48) + 48) % 48;
  if (m <= 12) return COS_7_5[m];
  if (m <= 24) return -COS_7_5[24 - m];
  if (m <= 36) return -COS_7_5[m - 24];
  return COS_7_5[48 - m];
}

export function sinStep(j: number): number {
  return cosStep(j - 12);
}

export function normRot(rot: number): number {
  return ((rot % ROT_STEPS) + ROT_STEPS) % ROT_STEPS;
}

export function yawCos(rot: number): number {
  return cosStep(2 * rot);
}

export function yawSin(rot: number): number {
  return sinStep(2 * rot);
}

export function yawQuat(rot: number): Quat {
  return { x: 0, y: sinStep(rot), z: 0, w: cosStep(rot) };
}

export function rollQuat(steps: number): Quat {
  return { x: 0, y: 0, z: sinStep(steps), w: cosStep(steps) };
}

export function mulQuat(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function rotateYaw(v: Vec3, rot: number): Vec3 {
  const c = yawCos(rot);
  const s = yawSin(rot);
  return { x: c * v.x + s * v.z, y: v.y, z: -s * v.x + c * v.z };
}

export function rotateByQuat(v: Vec3, q: Quat): Vec3 {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function length(v: Vec3): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

export function vec(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export const YAW_QUATS: Quat[] = Array.from({ length: ROT_STEPS }, (_, k) => yawQuat(k));
