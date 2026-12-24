// PT-2 결과 고정 테스트 (M1 해법, 빈 배치, 경사 몸의 해시·종료 틱·단계 수가 기록과 같은지)
import { expect, test } from 'vitest';
import { GOALS } from '../../src/sim/data/goals';
import { emptyLayout, type Layout } from '../../src/sim/layout';
import { simulate } from '../../src/sim/run';
import golden from '../fixtures/sim-golden.json';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';
import { goal, layoutOf, rapier } from './helpers';

const CASES: { name: string; goal: (typeof GOALS)[number]['id']; layout: Layout }[] = [
  ...M1_SOLUTIONS.map((s) => ({ name: s.name, goal: s.goal, layout: s.layout })),
  ...GOALS.map((g) => ({ name: `빈 배치 ${g.id}`, goal: g.id, layout: emptyLayout() })),
  { name: '경사 몸에 닿은 시작 공', goal: 'candle_out', layout: layoutOf([], [{ player: 1, pose: 'slope', gx: -13, gz: -8, yMm: 0, rot: 0 }]) },
];

test('PT-2 기록한 결과가 하나도 바뀌지 않는다', async () => {
  const R = await rapier();
  const rows = CASES.map((c) => {
    const o = simulate(R, goal(c.goal), c.layout);
    return { name: c.name, goal: c.goal, hash: o.hash, endTick: o.endTick, successTick: o.successTick, stages: o.stages, reason: o.reason, starCount: o.starCount };
  });
  expect(rows).toEqual(golden);
});
