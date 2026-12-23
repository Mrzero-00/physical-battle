// 작동 중 개입 규칙 (기록 형식, 입김·점프·박수의 범위와 세기, 입김 조준)
import { ROT_STEPS, rotateYaw, vec, yawCos, yawSin, type Vec3 } from './math';

export type NudgeKind = 'puff' | 'stomp' | 'clap';

export interface Nudge {
  player: number;
  kind: NudgeKind;
  xMm: number;
  zMm: number;
  rot: number;
}

export interface NudgeRecord extends Nudge {
  tick: number;
}

export type NudgeResult = 'ok' | 'miss' | 'far' | 'used' | 'frozen' | 'closed';

export const NUDGE_KINDS: NudgeKind[] = ['puff', 'stomp', 'clap'];
export const NEAR_CHAIN = 1.5;
export const LAST_CHANCE_TICKS = 300;
export const NUDGE_EXTRA_TICKS = 720;
export const PUFF = { range: 1.8, cos: 0.8, close: 0.35, top: 1.7, impulse: 6, speed: 2.5, carTurn: 3 };
export const STOMP = { range: 1.2, top: 1.2, impulse: 12, speed: 2.0 };
export const CLAP = { range: 3.0 };

export function flatDistance(n: Pick<Nudge, 'xMm' | 'zMm'>, p: Vec3): number {
  const dx = p.x - n.xMm / 1000;
  const dz = p.z - n.zMm / 1000;
  return Math.sqrt(dx * dx + dz * dz);
}

export function inReach(n: Nudge, p: Vec3): boolean {
  const d = flatDistance(n, p);
  if (n.kind === 'clap') return d <= CLAP.range;
  if (n.kind === 'stomp') return d <= STOMP.range && p.y <= STOMP.top;
  if (d > PUFF.range || p.y > PUFF.top) return false;
  if (d <= PUFF.close) return true;
  return along(p.x - n.xMm / 1000, p.z - n.zMm / 1000, n.rot) >= PUFF.cos * d;
}

export function kick(n: Nudge, p: Vec3, mass: number): Vec3 {
  const d = flatDistance(n, p);
  if (n.kind === 'puff') {
    const speed = Math.min(PUFF.speed, PUFF.impulse / mass) * (1 - (0.5 * d) / PUFF.range);
    return rotateYaw(vec(speed, 0, 0), n.rot);
  }
  const speed = Math.min(STOMP.speed, STOMP.impulse / mass) * (1 - (0.5 * d) / STOMP.range);
  const pull = d > 1e-6 ? speed / d : 0;
  return vec((n.xMm / 1000 - p.x) * pull, speed, (n.zMm / 1000 - p.z) * pull);
}

export function aimPuff(targets: Vec3[], xMm: number, zMm: number, facing: number): number {
  const n: Nudge = { player: 0, kind: 'puff', xMm, zMm, rot: facing };
  const hits = targets.filter((p) => inReach(n, p));
  if (hits.length === 0) return facing;
  const near = hits.reduce((best, p) => (flatDistance(n, p) < flatDistance(n, best) ? p : best));
  return flatDistance(n, near) > 1e-6 ? rotToward(near.x - xMm / 1000, near.z - zMm / 1000) : facing;
}

export function rotToward(dx: number, dz: number): number {
  let best = 0;
  for (let rot = 1; rot < ROT_STEPS; rot++) if (along(dx, dz, rot) > along(dx, dz, best) + 1e-9) best = rot;
  return best;
}

export function carTurn(heading: Vec3, rot: number): number {
  let best = 0;
  let bestAlong = along(heading.x, heading.z, rot);
  for (let step = 1; step <= PUFF.carTurn; step++) {
    for (const turn of [step, -step]) {
      const turned = rotateYaw(heading, turn);
      const a = along(turned.x, turned.z, rot);
      if (a <= bestAlong + 1e-9) continue;
      best = turn;
      bestAlong = a;
    }
  }
  return best;
}

function along(dx: number, dz: number, rot: number): number {
  return dx * yawCos(rot) - dz * yawSin(rot);
}
