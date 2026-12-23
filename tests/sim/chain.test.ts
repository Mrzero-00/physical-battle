// AC-12 연쇄 규칙 테스트
import { describe, expect, test } from 'vitest';
import { vec } from '../../src/sim/math';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';
import { chainKeys, goal, layoutOf, rapier, run, withStarter } from './helpers';

describe('AC-12 연쇄 규칙', () => {
  test('AC-12a 도미노 세트 2개는 세트마다 1단계씩 순서대로 기록된다', async () => {
    const R = await rapier();
    const layout = layoutOf([
      { kind: 'domino_set', gx: -9, gz: -8, yMm: 0, rot: 0 },
      { kind: 'domino_set', gx: -2, gz: -8, yMm: 0, rot: 0 },
    ]);
    const { outcome } = run(R, goal('candle_out'), layout);
    expect(chainKeys(outcome)).toEqual(['starter', 'part:1', 'part:2']);
    expect(outcome.stages).toBe(2);
    expect(outcome.chain.map((c) => c.label).slice(1)).toEqual(['도미노 5개 #1', '도미노 5개 #2']);
  });

  test('AC-12b 경사로와 경사 몸은 활성 물체가 처음 닿을 때 1단계다', async () => {
    const R = await rapier();
    const ramp = run(R, goal('candle_out'), layoutOf([{ kind: 'ramp', gx: -13, gz: -8, yMm: 0, rot: 0 }])).outcome;
    expect(chainKeys(ramp)).toEqual(['starter', 'part:1']);
    const slope = run(R, goal('candle_out'), layoutOf([], [{ player: 1, pose: 'slope', gx: -13, gz: -8, yMm: 0, rot: 0 }])).outcome;
    expect(chainKeys(slope)).toEqual(['starter', 'body:1']);
  });

  test('AC-12c 기둥 몸이 넘어지면 1단계다', async () => {
    const R = await rapier();
    const { outcome } = run(R, goal('candle_out'), layoutOf([], [{ player: 0, pose: 'pillar', gx: -10, gz: -8, yMm: 0, rot: 0 }]));
    expect(chainKeys(outcome).filter((k) => k === 'body:0')).toHaveLength(1);
    expect(outcome.frozenUsed).toBe(true);
  });

  test('AC-12d 원인 없이 스스로 움직인 부품은 단계가 아니다', async () => {
    const R = await rapier();
    const { outcome, events } = run(R, goal('candle_out'), layoutOf([{ kind: 'ping_pong_ball', gx: 0, gz: 12, yMm: 1500, rot: 0 }]));
    expect(events.some((e) => e.type === 'impact' && e.entity === outcome.chain[0].entity + 1)).toBe(true);
    expect(chainKeys(outcome)).not.toContain('part:1');
  });

  test('AC-12e 선풍기·자동차·스프링·오리는 켜질 때 1단계다', async () => {
    const R = await rapier();
    const fan = M1_SOLUTIONS.find((s) => s.name === '선풍기 바람');
    const spring = M1_SOLUTIONS.find((s) => s.reason === 'flame');
    if (!fan || !spring) throw new Error('fixtures');
    const fanRun = run(R, goal('candle_out'), fan.layout);
    expect(chainKeys(fanRun.outcome)).toContain('part:1');
    expect(fanRun.events.some((e) => e.type === 'device' && e.behavior === 'blower')).toBe(true);
    const springRun = run(R, goal('candle_out'), spring.layout);
    expect(chainKeys(springRun.outcome)).toContain('part:1');
    expect(springRun.events.some((e) => e.type === 'device' && e.behavior === 'launcher')).toBe(true);
    const carGoal = withStarter('candle_out', { kind: 'bowling_ball', position: vec(-2.0, 0, 1.0), rot: 0, velocity: vec(2.5, 0, 0) });
    const carRun = run(R, carGoal, layoutOf([{ kind: 'toy_car', gx: -4, gz: 4, yMm: 0, rot: 6 }]));
    expect(chainKeys(carRun.outcome)).toContain('part:1');
    expect(carRun.events.some((e) => e.type === 'device' && e.behavior === 'motor')).toBe(true);
    const duckRun = run(R, carGoal, layoutOf([{ kind: 'squeaky_duck', gx: -4, gz: 4, yMm: 0, rot: 0 }]));
    expect(chainKeys(duckRun.outcome)).toContain('part:1');
    expect(duckRun.events.some((e) => e.type === 'squeak')).toBe(true);
  });
});
