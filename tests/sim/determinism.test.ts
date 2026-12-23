// AC-9 결정론 테스트 (같은 배치 → 같은 해시·종료 틱·연쇄, 배열 순서 무관)
import { describe, expect, test } from 'vitest';
import { simulate } from '../../src/sim/run';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';
import { goal, rapier } from './helpers';

describe('AC-9 결정론', () => {
  test('AC-9 모든 해법을 새 World로 두 번 돌리면 결과가 같다', async () => {
    const R = await rapier();
    for (const s of M1_SOLUTIONS) {
      const a = simulate(R, goal(s.goal), s.layout);
      const b = simulate(R, goal(s.goal), s.layout);
      expect(b.hash, s.name).toBe(a.hash);
      expect(b.endTick, s.name).toBe(a.endTick);
      expect(b.chain.map((c) => [c.entity, c.tick, c.order]), s.name).toEqual(a.chain.map((c) => [c.entity, c.tick, c.order]));
    }
  });

  test('AC-9 placements 순서를 뒤섞어도 결과가 같다', async () => {
    const R = await rapier();
    for (const s of M1_SOLUTIONS.filter((x) => x.layout.placements.length > 1)) {
      const shuffled = {
        placements: [...s.layout.placements].reverse().map((p, i) => ({ ...p, id: 100 - i })),
        bodies: [...s.layout.bodies],
      };
      const a = simulate(R, goal(s.goal), s.layout);
      const b = simulate(R, goal(s.goal), shuffled);
      expect(b.hash, s.name).toBe(a.hash);
      expect(b.endTick, s.name).toBe(a.endTick);
    }
  });
});
