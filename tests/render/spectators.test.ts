// 구경 자리 테스트 (부품·가구·굳은 몸·서로와 겹치지 않고, 비어 있으면 원래 자리)
import { describe, expect, test } from 'vitest';
import { spectatorRect, spectatorSpots } from '../../src/game/spectators';
import { GOALS } from '../../src/sim/data/goals';
import { LIVING_ROOM as ROOM } from '../../src/sim/data/livingRoom';
import { collectSolids, emptyLayout, rectsOverlap, type Layout } from '../../src/sim/layout';
import { ART_STRESS } from '../fixtures/art-stress';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';

const { spectatorHomes: SPECTATOR_HOMES } = ROOM;
const FULL: Layout = { placements: ART_STRESS.placements, bodies: [] };

function expectClear(goalIndex: number, layout: Layout): void {
  const goal = GOALS[goalIndex];
  const spots = spectatorSpots(goal, layout);
  const rects = spots.map(spectatorRect);
  expect(spots).toHaveLength(4);
  rects.forEach((r, i) => rects.slice(i + 1).forEach((other) => expect(rectsOverlap(r, other), `P${i + 1}`).toBe(false)));
  for (const r of rects) {
    expect(r.minX >= ROOM.minX && r.maxX <= ROOM.maxX && r.minZ >= ROOM.minZ && r.maxZ <= ROOM.maxZ).toBe(true);
    for (const s of collectSolids(goal, layout)) expect(rectsOverlap(r, s.rect), `${goal.id} ${s.source}`).toBe(false);
  }
}

describe('구경 자리', () => {
  test('빈 방이면 원래 자리에 선다', () => {
    GOALS.forEach((goal) => expect(spectatorSpots(goal, emptyLayout())).toEqual(SPECTATOR_HOMES));
  });

  test('앞줄을 부품으로 가득 채워도 겹치지 않는 자리를 찾는다', () => {
    const goal = GOALS[0];
    const blocked = SPECTATOR_HOMES.some((h) => collectSolids(goal, FULL).some((s) => rectsOverlap(spectatorRect(h), s.rect)));
    expect(blocked).toBe(true);
    expectClear(0, FULL);
    expectClear(0, ART_STRESS);
  });

  test('모든 해법 배치에서 겹치지 않는다', () => {
    for (const s of M1_SOLUTIONS) expectClear(GOALS.findIndex((g) => g.id === s.goal), s.layout);
  });
});
