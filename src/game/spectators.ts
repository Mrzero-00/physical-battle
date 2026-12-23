// 캐릭터가 서는 자리 (시작 화면 자리, 작동 중 부품·가구·굳은 몸과 겹치지 않는 구경 자리)
import type { GoalDef } from '../sim/data/goals';
import { ROOM } from '../sim/data/room';
import { collectSolids, rectsOverlap, type Layout, type Rect } from '../sim/layout';
import { vec, type Vec3 } from '../sim/math';

export const TITLE_SPOTS = [vec(-1.9, 0, 3.5), vec(-0.75, 0, 2.6), vec(0.4, 0, 1.7), vec(1.55, 0, 0.8)];
export const SPECTATOR_HOMES = [vec(-2.9, 0, 3.6), vec(-1.9, 0, 3.6), vec(-0.9, 0, 3.6), vec(0.1, 0, 3.6)];
const HALF = 0.36;
const EDGE = 0.4;
const STEP = 0.25;
const DEPTH_COST = 3;

export function spectatorRect(spot: Vec3): Rect {
  return { minX: spot.x - HALF, maxX: spot.x + HALF, minZ: spot.z - HALF, maxZ: spot.z + HALF };
}

export function spectatorSpots(goal: GoalDef, layout: Layout): Vec3[] {
  const taken = collectSolids(goal, layout).map((s) => s.rect);
  const floor: Vec3[] = [];
  for (let x = ROOM.minX + EDGE; x <= ROOM.maxX - EDGE; x += STEP) {
    for (let z = ROOM.maxZ - EDGE; z >= ROOM.minZ + EDGE; z -= STEP) floor.push(vec(x, 0, z));
  }
  return SPECTATOR_HOMES.map((home) => {
    const cost = (p: Vec3) => Math.abs(p.x - home.x) + DEPTH_COST * Math.abs(p.z - home.z);
    const free = [home, ...floor].filter((p) => taken.every((r) => !rectsOverlap(spectatorRect(p), r)));
    const spot = free.reduce((best, p) => (cost(p) < cost(best) ? p : best), free[0] ?? home);
    taken.push(spectatorRect(spot));
    return spot;
  });
}
