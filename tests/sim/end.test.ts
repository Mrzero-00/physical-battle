// AC-14 종료 규칙 테스트
import { describe, expect, test } from 'vitest';
import { GOALS } from '../../src/sim/data/goals';
import { emptyLayout } from '../../src/sim/layout';
import { MAX_TICKS, QUIET_AFTER_ACTIVATION, SUCCESS_TAIL, simulate } from '../../src/sim/run';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';
import { goal, layoutOf, rapier } from './helpers';

describe('AC-14 종료', () => {
  test('AC-14 성공하면 endTick = successTick + 90', async () => {
    const R = await rapier();
    for (const s of M1_SOLUTIONS) {
      const o = simulate(R, goal(s.goal), s.layout);
      expect(o.successTick, s.name).not.toBeNull();
      expect(o.endTick, s.name).toBe((o.successTick as number) + SUCCESS_TAIL);
      expect(o.endTick).toBeLessThanOrEqual(MAX_TICKS);
    }
  });

  test('AC-14 멈춘 실패는 마지막 활성화 뒤 180틱 이상 지나서 끝나고 2400틱을 넘지 않는다', async () => {
    const R = await rapier();
    const cases = [
      ...GOALS.map((g) => ({ g, layout: emptyLayout() })),
      { g: goal('candle_out'), layout: layoutOf([{ kind: 'domino_set', gx: -9, gz: -8, yMm: 0, rot: 0 }]) },
    ];
    for (const { g, layout } of cases) {
      const o = simulate(R, g, layout);
      expect(o.success).toBe(false);
      const last = o.chain[o.chain.length - 1].tick;
      expect(o.endTick - last).toBeGreaterThanOrEqual(QUIET_AFTER_ACTIVATION);
      expect(o.endTick).toBeLessThanOrEqual(MAX_TICKS);
    }
  });
});
