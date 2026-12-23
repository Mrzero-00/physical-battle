// AC-13 목표 판정 테스트 (판정 이유별 성공·인정하지 않는 경우)
import { describe, expect, test } from 'vitest';
import { vec } from '../../src/sim/math';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';
import { goal, layoutOf, rapier, run, withStarter } from './helpers';

describe('AC-13 판정', () => {
  test('AC-13 wind·tilt·flame·impact·button 해법이 그 이유로 성공한다', async () => {
    const R = await rapier();
    for (const reason of ['wind', 'tilt', 'flame', 'impact', 'button'] as const) {
      const s = M1_SOLUTIONS.find((x) => x.reason === reason);
      if (!s) throw new Error(reason);
      const { outcome } = run(R, goal(s.goal), s.layout);
      expect(outcome.success, reason).toBe(true);
      expect(outcome.reason, reason).toBe(reason);
    }
  });

  test('AC-13 squeak: 머리에서 3 m 안의 삑 소리로 할아버지가 깬다', async () => {
    const R = await rapier();
    const g = withStarter('wake_grandpa', { kind: 'bowling_ball', position: vec(1.0, 0, 1.0), rot: 0, velocity: vec(2.0, 0, 0) });
    const { outcome } = run(R, g, layoutOf([{ kind: 'squeaky_duck', gx: 9, gz: 4, yMm: 0, rot: 0 }]));
    expect(outcome.success).toBe(true);
    expect(outcome.reason).toBe('squeak');
  });

  test('AC-13 touch: 움직이는 활성 물체가 할아버지에 닿으면 깬다', async () => {
    const R = await rapier();
    const g = withStarter('wake_grandpa', { kind: 'ping_pong_ball', position: vec(3.875, 2.2, 1.125), rot: 0, velocity: vec(0, 0, 0) });
    const { outcome } = run(R, g, layoutOf([]));
    expect(outcome.success).toBe(true);
    expect(outcome.reason).toBe('touch');
  });

  test('AC-13 머리에서 3 m 밖의 삑 소리는 인정하지 않는다', async () => {
    const R = await rapier();
    const g = withStarter('wake_grandpa', { kind: 'bowling_ball', position: vec(-1.0, 0, 3.0), rot: 0, velocity: vec(-2.0, 0, 0) });
    const { outcome, events } = run(R, g, layoutOf([{ kind: 'squeaky_duck', gx: -10, gz: 12, yMm: 0, rot: 0 }]));
    expect(events.some((e) => e.type === 'squeak')).toBe(true);
    expect(outcome.success).toBe(false);
  });

  test('AC-13 원인 없이 스스로 떨어진 공이 촛불에 닿아도 인정하지 않는다', async () => {
    const R = await rapier();
    const { outcome, events } = run(R, goal('candle_out'), layoutOf([{ kind: 'ping_pong_ball', gx: 14, gz: -13, yMm: 1400, rot: 0 }]));
    expect(events.some((e) => e.type === 'impact' && e.position.x > 3)).toBe(true);
    expect(outcome.success).toBe(false);
  });
});
