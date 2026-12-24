// 콩 캐릭터 이동 (카메라 기준 방향, 벽·가구 충돌, 바라보는 방향)
import type { GoalDef } from '../sim/data/goals';
import type { RoomDef } from '../sim/data/room';
import { footprint, type Rect } from '../sim/layout';
import { rotateYaw, vec } from '../sim/math';
import type { PlayerIntent } from '../input/Input';

export const MOVE_SPEED = 3.2;
const RADIUS = 0.28;
const SQRT1_2 = Math.SQRT1_2;

export interface Character {
  index: number;
  x: number;
  z: number;
  fx: number;
  fz: number;
  walk: number;
}

export function spawnCharacter(index: number, room: RoomDef): Character {
  const s = room.spawns[index];
  return { index, x: s.x, z: s.z, fx: -SQRT1_2, fz: -SQRT1_2, walk: 0 };
}

export function obstaclesFor(goal: GoalDef): Rect[] {
  const rects: Rect[] = goal.room.furniture.filter((f) => f.box.min.y < 0.3).map((f) => ({ minX: f.box.min.x, maxX: f.box.max.x, minZ: f.box.min.z, maxZ: f.box.max.z }));
  for (const fx of goal.fixtures) rects.push(footprint(fx, fx.position.x, fx.position.z, fx.rot));
  return rects;
}

export function screenToWorld(mx: number, my: number): { x: number; z: number } {
  return { x: (mx - my) * SQRT1_2, z: (-mx - my) * SQRT1_2 };
}

function pushOut(c: Character, r: Rect): void {
  const nx = Math.max(r.minX, Math.min(c.x, r.maxX));
  const nz = Math.max(r.minZ, Math.min(c.z, r.maxZ));
  const dx = c.x - nx;
  const dz = c.z - nz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= RADIUS * RADIUS) return;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    c.x = nx + (dx / d) * RADIUS;
    c.z = nz + (dz / d) * RADIUS;
    return;
  }
  const left = c.x - r.minX;
  const right = r.maxX - c.x;
  const back = c.z - r.minZ;
  const front = r.maxZ - c.z;
  const m = Math.min(left, right, back, front);
  if (m === left) c.x = r.minX - RADIUS;
  else if (m === right) c.x = r.maxX + RADIUS;
  else if (m === back) c.z = r.minZ - RADIUS;
  else c.z = r.maxZ + RADIUS;
}

export function moveCharacter(c: Character, intent: PlayerIntent, dt: number, obstacles: Rect[], room: RoomDef): boolean {
  const dir = screenToWorld(intent.moveX, intent.moveY);
  const len = Math.sqrt(dir.x * dir.x + dir.z * dir.z);
  if (len < 0.05) return false;
  c.fx = dir.x / len;
  c.fz = dir.z / len;
  c.x += dir.x * MOVE_SPEED * dt;
  c.z += dir.z * MOVE_SPEED * dt;
  for (const r of obstacles) pushOut(c, r);
  c.x = Math.max(room.minX + RADIUS, Math.min(room.maxX - RADIUS, c.x));
  c.z = Math.max(room.minZ + RADIUS, Math.min(room.maxZ - RADIUS, c.z));
  c.walk += dt * 10;
  return true;
}

export function faceToward(c: Character, dx: number, dz: number): void {
  const len = Math.sqrt(dx * dx + dz * dz);
  if (len < 1e-6) return;
  c.fx = dx / len;
  c.fz = dz / len;
}

export function faceRot(c: Character, rot: number): void {
  const ahead = rotateYaw(vec(1, 0, 0), rot);
  c.fx = ahead.x;
  c.fz = ahead.z;
}

export function facingRot(c: Character): number {
  const angle = Math.atan2(-c.fz, c.fx);
  return ((Math.round(angle / (Math.PI / 12)) % 24) + 24) % 24;
}

export function facingYaw(c: Character): number {
  return Math.atan2(-c.fz, c.fx);
}
