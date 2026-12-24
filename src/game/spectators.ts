// 작동 중에 구경하는 자리 (부품·가구·굳은 몸과 겹치지 않는, 원래 자리에서 가까운 곳)
import type { GoalDef } from '../sim/data/goals';
import { collectSolids, rectsOverlap, type Layout, type Rect } from '../sim/layout';
import { vec, type Vec3 } from '../sim/math';

const HALF = 0.36;
const EDGE = 0.4;
const STEP = 0.25;
const DEPTH_COST = 3;

export function spectatorRect(spot: Vec3): Rect {
  return { minX: spot.x - HALF, maxX: spot.x + HALF, minZ: spot.z - HALF, maxZ: spot.z + HALF };
}

export function spectatorSpots(goal: GoalDef, layout: Layout): Vec3[] {
  const { minX, maxX, minZ, maxZ, spectatorHomes } = goal.room;
  const taken = collectSolids(goal, layout).map((s) => s.rect);
  const floor: Vec3[] = [];
  for (let x = minX + EDGE; x <= maxX - EDGE; x += STEP) {
    for (let z = maxZ - EDGE; z >= minZ + EDGE; z -= STEP) floor.push(vec(x, 0, z));
  }
  return spectatorHomes.map((home) => {
    const cost = (p: Vec3) => Math.abs(p.x - home.x) + DEPTH_COST * Math.abs(p.z - home.z);
    const free = [home, ...floor].filter((p) => taken.every((r) => !rectsOverlap(spectatorRect(p), r)));
    const spot = free.reduce((best, p) => (cost(p) < cost(best) ? p : best), free[0] ?? home);
    taken.push(spectatorRect(spot));
    return spot;
  });
}
