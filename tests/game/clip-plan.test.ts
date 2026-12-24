// CL-2 클립 구간 테스트 (기록된 결과의 구간, 개입 앞까지 늘리기, 기다림 빨리 감기, 실패의 끝, 길이 한도)
import { describe, expect, test } from 'vitest';
import { CARD_SECONDS, paceAt, planClip } from '../../src/game/clipPlan';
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
      ['도미노 두 줄 → 기둥 몸 → 선풍기', 0, 338, 8.63],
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
    expect(planClip(outcome({ endTick: 2400, last: 500 }))).toEqual({ from: 290, to: 800, fast: null, seconds: 10.3 });
  });

  test('개입 전에 연쇄 없이 6초 넘게 기다렸으면, 그 사이를 1초로 빨리 감아 마지막 연쇄부터 보여 준다', () => {
    const plan = (successTick: number, nudges: number[]) => planClip(outcome({ successTick, endTick: successTick + 90, last: 264, nudges }));
    expect(plan(920, [919])).toEqual({ from: 175, to: 1010, fast: [354, 799], seconds: 10.5 });
    expect(plan(920, [919, 919]), '같은 틱의 두 명').toEqual(plan(920, [919]));
    expect(plan(625, [624]), '6초').toMatchObject({ from: 265, fast: null });
    expect(plan(626, [625]), '6초를 넘음').toMatchObject({ from: 175, fast: [354, 505] });
    expect(plan(920, [700, 919]), '앞사람의 개입 뒤로는 짧게 기다림').toMatchObject({ from: 560, fast: null });
    expect(plan(1039, [919]), '감기 앞에 1초가 남음').toMatchObject({ from: 294, fast: [354, 799] });
    expect(plan(1040, [919]), '감기 앞에 1초가 남지 않음').toMatchObject({ from: 680, fast: null });
    expect(planClip(outcome({ endTick: 1000, last: 264, nudges: [919] })), '실패').toEqual({ from: 105, to: 1000, fast: [354, 799], seconds: 10.3 });
  });

  test('살린 배치는 모두 끊기기 전의 마지막 연쇄부터 보인다', async () => {
    const R = await rapier();
    for (const r of RESCUES.filter((x) => x.effect === 'saved')) {
      const o = simulate(R, goal(r.goal), r.layout, { nudges: [r.nudge] });
      const before = o.chain.filter((c) => c.tick < r.nudge.tick);
      expect(planClip(o).from, r.name).toBeLessThan(before[before.length - 1].tick);
    }
  });

  test('재생 속도를 따라 끝까지 보면 계획한 길이와 같고, 속도가 바뀌는 틱에서 멈춘다', () => {
    const plans = [
      planClip(outcome({ successTick: 440, endTick: 530, last: 421 })),
      planClip(outcome({ successTick: 920, endTick: 1010, last: 264, nudges: [919] })),
      planClip(outcome({ endTick: 2400, last: 30, nudges: [2300] })),
    ];
    for (const plan of plans) {
      const stops: number[] = [];
      let shown = 0;
      for (let tick = plan.from; tick < plan.to; tick++) {
        const { rate, until } = paceAt(plan, tick);
        expect(until).toBeGreaterThan(tick);
        if (stops.at(-1) !== until) stops.push(until);
        shown += 1 / rate / 60;
      }
      const extra = plan.to === 2390 ? 0 : 1.2;
      expect(shown + extra + CARD_SECONDS, JSON.stringify(plan)).toBeCloseTo(plan.seconds, 6);
      expect(stops).toEqual([...(plan.fast ?? []), plan.to]);
    }
    expect(paceAt(plans[1], 353).rate).toBe(1);
    expect(paceAt(plans[1], 354).rate).toBeCloseTo(445 / 60, 9);
    expect(paceAt(plans[1], 799).rate).toBe(1);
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
