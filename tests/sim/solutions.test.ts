// AC-10·AC-11 해법 배치·빈 배치 테스트
import { describe, expect, test } from 'vitest';
import { GOALS } from '../../src/sim/data/goals';
import { emptyLayout, validateLayout } from '../../src/sim/layout';
import { simulate } from '../../src/sim/run';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';
import { goal, rapier } from './helpers';

describe('AC-10 해법', () => {
  test('AC-10 해법 구성: 목표마다 1개 이상, 촛불은 이유 2종, 굳은 몸 해법 1개 이상', () => {
    for (const g of GOALS) expect(M1_SOLUTIONS.some((s) => s.goal === g.id), g.id).toBe(true);
    const candleReasons = new Set(M1_SOLUTIONS.filter((s) => s.goal === 'candle_out').map((s) => s.reason));
    expect(candleReasons.has('wind')).toBe(true);
    expect(candleReasons.has('tilt') || candleReasons.has('flame')).toBe(true);
    expect(M1_SOLUTIONS.some((s) => s.layout.bodies.length > 0)).toBe(true);
  });

  test('AC-10 모든 해법이 배치 검증을 통과하고 성공한다', async () => {
    const R = await rapier();
    for (const s of M1_SOLUTIONS) {
      const check = validateLayout(goal(s.goal), s.layout, 2);
      expect(check.errors, s.name).toEqual([]);
      const o = simulate(R, goal(s.goal), s.layout);
      expect(o.success, s.name).toBe(true);
      expect(o.reason, s.name).toBe(s.reason);
      expect(o.starCount, s.name).toBeGreaterThanOrEqual(s.minStars);
    }
  });
});

describe('AC-11 빈 배치', () => {
  test('AC-11 세 목표 모두 실패하고 단계 0, 끊긴 지점은 시작 물체다', async () => {
    const R = await rapier();
    for (const g of GOALS) {
      const o = simulate(R, g, emptyLayout());
      expect(o.success, g.id).toBe(false);
      expect(o.stages, g.id).toBe(0);
      expect(o.breakPoint?.key, g.id).toBe('starter');
    }
  });
});
