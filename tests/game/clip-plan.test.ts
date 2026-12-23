// CL-2 클립 구간 테스트 (기록된 결과의 구간, 개입 앞까지 늘리기, 실패의 끝, 길이 한도)
import { describe, expect, test } from 'vitest';
import { planClip } from '../../src/game/clipPlan';
import { emptyLayout } from '../../src/sim/layout';
import { simulate, type RunOutcome } from '../../src/sim/run';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';
import { RESCUES } from '../fixtures/m2-rescues';
import { goal, rapier } from '../sim/helpers';

const LONGEST = 15.5;

function outcome(ticks: { successTick?: number; endTick: number; last?: number; nudges?: number[] }) {
  const step = { order: 0, entity: 0, key: '', label: '', icon: '', cause: null };
  return {
    successTick: ticks.successTick ?? null,
    endTick: ticks.endTick,
    chain: [{ ...step, tick: 0 }, { ...step, tick: ticks.last ?? 0 }],
    nudges: (ticks.nudges ?? []).map((tick, player) => ({ tick, player, kind: 'puff' as const, xMm: 0, zMm: 0, rot: 0 })),
  };
}

describe('CL-2 클립 구간', () => {
  test('기록된 결과 다섯 개의 구간과 길이', async () => {
    const R = await rapier();
    const solved = (name: string) => {
      const s = M1_SOLUTIONS.find((m) => m.name === name);
      if (!s) throw new Error(name);
      return simulate(R, goal(s.goal), s.layout);
    };
    const rows: [string, RunOutcome][] = [
      ...['선풍기 바람', '도미노 두 줄 → 기둥 몸 → 선풍기', '날아가는 자동차'].map((name): [string, RunOutcome] => [name, solved(name)]),
      ['빈 촛불', simulate(R, goal('candle_out'), emptyLayout())],
      ['빈 TV', simulate(R, goal('tv_on'), emptyLayout())],
    ];
    expect(
      rows.map(([name, o]) => {
        const { from, to, seconds } = planClip(o);
        return [name, from, to, Math.round(seconds * 100) / 100];
      }),
    ).toEqual([
      ['선풍기 바람', 80, 530, 10.5],
      ['도미노 두 줄 → 기둥 몸 → 선풍기', 0, 358, 8.97],
      ['날아가는 자동차', 0, 226, 6.77],
      ['빈 촛불', 0, 300, 6.8],
      ['빈 TV', 0, 243, 5.85],
    ]);
  });

  test('개입이 구간보다 앞이면 2초 앞까지 늘리되, 5초를 늘려도 닿지 않으면 그대로다', () => {
    const from = (nudge: number) => planClip(outcome({ successTick: 1000, endTick: 1090, last: 900, nudges: [nudge] })).from;
    expect([from(1000 - 240), from(1000 - 241), from(1000 - 540), from(1000 - 541)]).toEqual([640, 639, 340, 640]);
    expect(planClip(outcome({ successTick: 100, endTick: 190, nudges: [30] })).from, '0틱보다 앞으로 가지 않음').toBe(0);
    expect(planClip(outcome({ successTick: 1000, endTick: 1090, nudges: [200, 700] })).from, '마지막 개입만 봄').toBe(580);
  });

  test('실패는 마지막 연쇄나 개입 뒤 1.5~5초에서 끝나고, 멈춰 있던 마지막 1초는 뺀다', () => {
    const to = (o: Parameters<typeof outcome>[0]) => planClip(outcome(o)).to;
    expect(to({ endTick: 700, last: 460 }), '멈춘 1초를 뺌').toBe(640);
    expect(to({ endTick: 2400, last: 500 }), '오래 구르는 공은 5초 뒤에 자름').toBe(800);
    expect(to({ endTick: 760, last: 300, nudges: [700] }), '60틱 뒤에 끝난 개입까지 보임').toBe(760);
    expect(to({ endTick: 900, last: 300, nudges: [780] }), '개입 뒤 1.5초').toBe(870);
    expect(planClip(outcome({ endTick: 2400, last: 500 }))).toEqual({ from: 290, to: 800, seconds: 10.3 });
  });

  test('모든 해법과 개입 배치에서 구간이 작동 안에 있고 15.5초를 넘지 않는다', async () => {
    const R = await rapier();
    const all = [
      ...M1_SOLUTIONS.map((s) => simulate(R, goal(s.goal), s.layout)),
      ...RESCUES.flatMap((r) => [simulate(R, goal(r.goal), r.layout), simulate(R, goal(r.goal), r.layout, { nudges: [r.nudge] })]),
    ];
    for (const o of all) {
      const { from, to, seconds } = planClip(o);
      expect(from).toBeGreaterThanOrEqual(0);
      expect(from).toBeLessThan(to);
      expect(to).toBeLessThanOrEqual(o.endTick);
      expect(seconds).toBeLessThanOrEqual(LONGEST);
    }
    expect(planClip(outcome({ successTick: 2000, endTick: 2090, nudges: [1460] })).seconds, '가장 긴 성공').toBeCloseTo(LONGEST, 9);
    expect(planClip(outcome({ endTick: 2400, last: 2399, nudges: [1710] })).seconds, '가장 긴 실패').toBeLessThanOrEqual(15.3 + 1e-9);
  });
});
