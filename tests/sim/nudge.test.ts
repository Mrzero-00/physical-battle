// IV-2~IV-6 개입 규칙 테스트 (범위·세기·조준, 기록과 재생, 마지막 기회, 반칙)
import { describe, expect, test } from 'vitest';
import { GOALS, type GoalDef, type StarterDef } from '../../src/sim/data/goals';
import { emptyLayout, type FrozenBody, type Layout } from '../../src/sim/layout';
import { rotateByQuat, vec, type Vec3 } from '../../src/sim/math';
import {
  LAST_CHANCE_TICKS,
  NEAR_CHAIN,
  NUDGE_EXTRA_TICKS,
  aimPuff,
  carTurn,
  inReach,
  kick,
  rotToward,
  type Nudge,
  type NudgeKind,
  type NudgeRecord,
} from '../../src/sim/nudge';
import type { Rapier } from '../../src/sim/rapier';
import { MAX_TICKS, QUIET_HOLD, RunSim, SUCCESS_TAIL, simulate, type RunOutcome, type SimEntity, type SimEvent } from '../../src/sim/run';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';
import { ENDLESS_ROLL, WEAK_LAYOUTS } from '../fixtures/weak-layouts';
import { chainKeys, goal, layoutOf, rapier, withStarter } from './helpers';

const puff = (xMm: number, zMm: number, rot = 0): Nudge => ({ player: 0, kind: 'puff', xMm, zMm, rot });
const stomp = (xMm: number, zMm: number): Nudge => ({ player: 0, kind: 'stomp', xMm, zMm, rot: 0 });
const still = (kind: StarterDef['kind'], position: Vec3): StarterDef => ({ kind, position, rot: 0, velocity: null });

function finish(sim: RunSim): RunOutcome {
  while (!sim.finished) sim.step();
  sim.dispose();
  return sim.outcome as RunOutcome;
}

function untilWindow(sim: RunSim): RunSim {
  while (!sim.finished && sim.lastChance === null) sim.step();
  return sim;
}

function applyNow(sim: RunSim): SimEvent[] {
  const events: SimEvent[] = [];
  (sim as unknown as { applyNudges(events: SimEvent[]): boolean }).applyNudges(events);
  return events;
}

function part(sim: RunSim, id: number): SimEntity {
  return sim.entities.find((e) => e.partId === id) as SimEntity;
}

function speed(e: SimEntity, body = 0): Vec3 {
  const v = e.bodies[body].body.linvel();
  return vec(v.x, v.y, v.z);
}

function near(actual: Vec3, expected: Vec3, message: string, digits = 6): void {
  for (const axis of ['x', 'y', 'z'] as const) expect(actual[axis], `${message} ${axis}`).toBeCloseTo(expected[axis], digits);
}

function same(a: RunOutcome, b: RunOutcome, message: string): void {
  const pick = (o: RunOutcome) => ({ hash: o.hash, endTick: o.endTick, stages: o.stages, success: o.success, nudges: o.nudges, chain: o.chain });
  expect(pick(a), message).toEqual(pick(b));
}

describe('IV-4 범위와 세기', () => {
  test('곁 1.5 m, 창 300틱, 개입 뒤 720틱', () => {
    expect([NEAR_CHAIN, LAST_CHANCE_TICKS, NUDGE_EXTRA_TICKS]).toEqual([1.5, 300, 720]);
  });

  test('입김은 1.8 m·코사인 0.8·높이 1.7 m 안, 0.35 m 안이면 방향과 상관없이 닿는다', () => {
    const cases: [string, Nudge, Vec3, boolean][] = [
      ['1.799 m', puff(0, 0), vec(1.799, 0.2, 0), true],
      ['1.801 m', puff(0, 0), vec(1.801, 0.2, 0), false],
      ['코사인 0.803', puff(0, 0), vec(0.808, 0.2, 0.6), true],
      ['코사인 0.797', puff(0, 0), vec(0.792, 0.2, 0.6), false],
      ['반대쪽 코사인 0.803', puff(0, 0), vec(0.808, 0.2, -0.6), true],
      ['높이 1.699 m', puff(0, 0), vec(1, 1.699, 0), true],
      ['높이 1.701 m', puff(0, 0), vec(1, 1.701, 0), false],
      ['등 뒤 0.349 m', puff(0, 0), vec(-0.349, 0.2, 0), true],
      ['등 뒤 0.351 m', puff(0, 0), vec(-0.351, 0.2, 0), false],
      ['위쪽(6) 방향', puff(1000, 2000, 6), vec(1, 0.2, 0.5), true],
      ['위쪽(6)의 반대', puff(1000, 2000, 6), vec(1, 0.2, 3.5), false],
    ];
    for (const [name, n, p, hit] of cases) expect(inReach(n, p), name).toBe(hit);
  });

  test('점프는 둘레 1.2 m·높이 1.2 m 안에 닿는다', () => {
    const cases: [string, Vec3, boolean][] = [
      ['1.199 m', vec(0, 0.2, 1.199), true],
      ['1.201 m', vec(0, 0.2, 1.201), false],
      ['등 뒤', vec(-1.1, 0.2, 0), true],
      ['높이 1.199 m', vec(0.5, 1.199, 0), true],
      ['높이 1.201 m', vec(0.5, 1.201, 0), false],
    ];
    for (const [name, p, hit] of cases) expect(inReach(stomp(0, 0), p), name).toBe(hit);
  });

  test('더하는 속도가 식과 같다', () => {
    near(kick(puff(0, 0), vec(0.9, 0, 0), 6), vec(0.75, 0, 0), '무거운 공 절반 거리');
    near(kick(puff(0, 0), vec(0, 0, 0), 0.05), vec(2.5, 0, 0), '가벼운 공 최대');
    near(kick(puff(0, 0, 6), vec(0, 0, -1.8), 12), vec(0, 0, -0.25), '위쪽 방향 끝');
    near(kick(puff(0, 0, 3), vec(0, 0, 0), 3), vec(Math.SQRT2, 0, -Math.SQRT2), '비스듬한 방향');
    near(kick(stomp(0, 0), vec(0.6, 0, 0), 12), vec(-0.75, 0.75, 0), '점프는 끌어당김');
    near(kick(stomp(0, 0), vec(0, 0, -1.2), 0.05), vec(0, 1, 1), '점프 끝');
    near(kick(stomp(0, 0), vec(0, 5, 0), 6), vec(0, 2, 0), '거리 0이면 위로만');
  });

  test('입김 조준은 앞에 있는 것 중 가장 가까운 물체를 15° 단위로 향한다', () => {
    const ahead = vec(1, 0.2, -0.5);
    const closer = vec(0.8, 0.2, 0.2);
    expect(aimPuff([ahead], 0, 0, 0)).toBe(2);
    expect(aimPuff([ahead, closer], 0, 0, 0), '가까운 쪽').toBe(23);
    expect(aimPuff([ahead, vec(-0.5, 0.2, 0)], 0, 0, 0), '등 뒤는 보지 않음').toBe(2);
    expect(aimPuff([vec(3, 0.2, 0)], 0, 0, 5), '닿는 것이 없으면 보는 방향').toBe(5);
    expect(aimPuff([], 0, 0, 7)).toBe(7);
    expect(aimPuff([vec(0, 0.2, 0)], 0, 0, 9), '겹쳐 섰을 때').toBe(9);
    for (let rot = 0; rot < 24; rot++) {
      const a = (rot * Math.PI) / 12;
      expect(rotToward(Math.cos(a + 0.12), -Math.sin(a + 0.12)), `방향 ${rot}`).toBe(rot);
    }
  });

  test('달리는 자동차는 입김 쪽으로 45°까지만 돈다', () => {
    const turns = Array.from({ length: 24 }, (_, rot) => carTurn(vec(1, 0, 0), rot));
    expect(turns).toEqual([0, 1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, -3, -3, -3, -3, -3, -3, -3, -3, -3, -2, -1]);
  });
});

describe('IV-4 시뮬레이션에서 쓰기', () => {
  const ball = withStarter('candle_out', still('bowling_ball', vec(0, 0, 2)));

  function scene(R: Rapier, g: GoalDef, layout: Layout, players = 4): RunSim {
    return new RunSim(R, g, layout, { players });
  }

  test('연쇄 물체에서 1.5 m까지가 곁이다', async () => {
    const sim = scene(await rapier(), ball, emptyLayout());
    expect(sim.checkNudge(0, 'puff', -1499, 2000, 0)).toBe('ok');
    expect(sim.checkNudge(0, 'stomp', -1499, 2000, 0), '곁이지만 점프는 안 닿음').toBe('miss');
    expect(sim.checkNudge(0, 'puff', -1499, 2000, 12), '등지고 입김').toBe('miss');
    expect(sim.checkNudge(0, 'puff', -1501, 2000, 0)).toBe('far');
    sim.dispose();
  });

  test('연쇄에 없는 부품은 곁이 되지 못하고, 들어온 뒤에는 고정된 부품도 곁이 된다', async () => {
    const R = await rapier();
    const roll = withStarter('candle_out', { kind: 'bowling_ball', position: vec(0, 0, 2), rot: 0, velocity: vec(2, 0, 0) });
    const sim = scene(R, roll, layoutOf([{ kind: 'plank', gx: 6, gz: 8, yMm: 0, rot: 6 }]));
    expect(sim.checkNudge(0, 'puff', 2600, 2000, 0), '아직 안 닿은 판자 곁').toBe('far');
    while (!part(sim, 1).active) sim.step();
    expect(sim.checkNudge(0, 'puff', 2950, 2000, 0), '닿은 판자 곁').toBe('miss');
    sim.dispose();
  });

  test('거절해도 기회는 남고, 이유는 끝남·굳음·씀·멂·빗나감 순서로 하나만 나온다', async () => {
    const R = await rapier();
    const body: FrozenBody = { player: 1, pose: 'pillar', gx: -12, gz: 12, yMm: 0, rot: 0 };
    const sim = scene(R, ball, layoutOf([], [body]));
    expect(sim.nudge(0, 'puff', 4000, 3500, 0)).toBe('far');
    expect(sim.nudge(0, 'puff', -1000, 2000, 12)).toBe('miss');
    expect(sim.nudge(0, 'clap', -1000, 2000, 0), '고양이가 없는 박수').toBe('miss');
    expect(sim.nudge(1, 'puff', -1000, 2000, 0)).toBe('frozen');
    expect(sim.nudge(1, 'puff', 4000, 3500, 0), '굳음이 멂보다 먼저').toBe('frozen');
    expect(sim.nudge(4, 'puff', -1000, 2000, 0), '없는 자리').toBe('closed');
    sim.step();
    expect(sim.nudges).toEqual([]);
    expect(sim.nudge(0, 'puff', -1000, 2000, 0)).toBe('ok');
    expect(sim.nudge(0, 'stomp', 0, 2000, 0), '같은 틱에 한 번 더').toBe('used');
    sim.step();
    expect(sim.nudges).toEqual([{ tick: 1, player: 0, kind: 'puff', xMm: -1000, zMm: 2000, rot: 0 }]);
    expect(sim.nudge(0, 'puff', 4000, 3500, 0), '씀이 멂보다 먼저').toBe('used');
    sim.dispose();
    const replay = new RunSim(R, ball, emptyLayout());
    expect(replay.checkNudge(0, 'puff', -1000, 2000, 0), '인원 없이 만든 시뮬레이션').toBe('closed');
    replay.dispose();
  });

  test('범위 안의 동적 바디마다 한 번씩 식대로 더하고, 잠든 것도 깨운다', async () => {
    const R = await rapier();
    const layout = layoutOf([
      { kind: 'book', gx: 2, gz: 8, yMm: 0, rot: 0 },
      { kind: 'domino_set', gx: 1, gz: 10, yMm: 0, rot: 0 },
      { kind: 'ping_pong_ball', gx: 12, gz: 12, yMm: 0, rot: 0 },
    ]);
    for (const n of [puff(-500, 2000, 0), stomp(500, 2300)] as Nudge[]) {
      const sim = scene(R, ball, layout);
      for (let i = 0; i < 200; i++) sim.step();
      const bodies = sim.entities.filter((e) => e.role === 'starter' || e.trackable).flatMap((e) => e.bodies.map((b) => b.body)).filter((b) => b.isDynamic());
      const candle = sim.entities.find((e) => e.key === 'candle') as SimEntity;
      const before = bodies.map((b) => ({ v: { ...b.linvel() }, p: { ...b.translation() } }));
      expect(sim.nudge(0, n.kind, n.xMm, n.zMm, n.rot)).toBe('ok');
      applyNow(sim);
      let hits = 0;
      bodies.forEach((b, i) => {
        const hit = inReach(n, before[i].p);
        if (hit) hits++;
        const dv = hit ? kick(n, before[i].p, b.mass()) : vec(0, 0, 0);
        near(b.linvel(), vec(before[i].v.x + dv.x, before[i].v.y + dv.y, before[i].v.z + dv.z), `${n.kind} 바디 ${i}`);
        if (hit) expect(b.isSleeping(), '깨어남').toBe(false);
      });
      expect(hits, n.kind).toBeGreaterThanOrEqual(3);
      expect(hits, n.kind).toBeLessThan(bodies.length);
      expect(speed(candle)).toEqual(vec(0, 0, 0));
      sim.dispose();
    }
  });

  test('촛불에는 속도를 주지 않고, 고정된 부품과 경사 몸은 맞지 않는다', async () => {
    const R = await rapier();
    const byCandle = withStarter('candle_out', still('ping_pong_ball', vec(2.5, 0, -3.25)));
    const sim = scene(R, byCandle, emptyLayout());
    const candle = sim.entities.find((e) => e.key === 'candle') as SimEntity;
    expect(sim.nudge(0, 'puff', 2300, -3250, 0)).toBe('ok');
    applyNow(sim);
    expect(speed(candle)).toEqual(vec(0, 0, 0));
    expect(sim.targetInReach('puff', 2300, -3250, 0), '촛불이 범위 안').toBeTruthy();
    expect(sim.targetInReach('puff', 2300, -3250, 12), '등지면 범위 밖').toBeNull();
    sim.dispose();
    const fixed = layoutOf([{ kind: 'plank', gx: -8, gz: 8, yMm: 0, rot: 6 }], [{ player: 3, pose: 'slope', gx: -8, gz: 11, yMm: 0, rot: 0 }]);
    const other = scene(R, ball, fixed);
    expect(other.checkNudge(0, 'puff', -1200, 2000, 12), '판자와 경사 몸 쪽으로').toBe('miss');
    other.dispose();
  });

  test('사이의 가구는 막지 않는다', async () => {
    const across = withStarter('candle_out', still('bowling_ball', vec(-0.5, 0, 0.6)));
    const sim = scene(await rapier(), across, layoutOf([{ kind: 'book', gx: -2, gz: -4, yMm: 0, rot: 0 }]));
    expect(sim.nudge(0, 'puff', -500, 700, 6)).toBe('ok');
    applyNow(sim);
    expect(speed(part(sim, 1)).z, '커피 테이블 건너편의 책').toBeLessThan(-1);
    sim.dispose();
  });

  test('달리는 자동차는 빨라지지 않고 방향만 바뀌고, 멈춘 자동차는 밀린다', async () => {
    const R = await rapier();
    const car = withStarter('candle_out', still('toy_car', vec(-1, 0, 2)));
    const heading = (sim: RunSim) => rotateByQuat(vec(1, 0, 0), sim.entities.find((e) => e.role === 'starter')?.bodies[0].body.rotation() ?? { x: 0, y: 0, z: 0, w: 1 });
    for (const [rot, turned] of [[2, 2], [9, 3], [22, -2]] as const) {
      const sim = scene(R, car, emptyLayout());
      for (let i = 0; i < 30; i++) sim.step();
      const starter = sim.entities.find((e) => e.role === 'starter') as SimEntity;
      const p = starter.bodies[0].body.translation();
      const from = speed(starter);
      const a = (rot * Math.PI) / 12;
      expect(sim.nudge(0, 'puff', Math.round((p.x - Math.cos(a) * 0.5) * 1000), Math.round((p.z + Math.sin(a) * 0.5) * 1000), rot)).toBe('ok');
      applyNow(sim);
      const t = (turned * Math.PI) / 12;
      near(heading(sim), vec(Math.cos(t), 0, -Math.sin(t)), `입김 ${rot}`, 2);
      const kept = Math.hypot(from.x, from.z);
      near(speed(starter), vec(Math.cos(t) * kept, from.y, -Math.sin(t) * kept), `입김 ${rot} 빠르기는 그대로`, 2);
      for (let i = 0; i < 20; i++) sim.step();
      const v = speed(starter);
      const pace = Math.hypot(v.x, v.z);
      expect(pace, '계속 달림').toBeGreaterThan(1.4);
      near(vec(v.x / pace, 0, v.z / pace), vec(Math.cos(t), 0, -Math.sin(t)), `입김 ${rot} 뒤에 달리는 방향`, 2);
      sim.dispose();
    }
    const parked = scene(R, withStarter('candle_out', still('bowling_ball', vec(0, 0, 2))), layoutOf([{ kind: 'toy_car', gx: 2, gz: 8, yMm: 0, rot: 6 }]));
    expect(parked.nudge(0, 'puff', -300, 2000, 0)).toBe('ok');
    applyNow(parked);
    expect(speed(part(parked, 1)).x).toBeGreaterThan(1.5);
    parked.dispose();
    const jumping = scene(R, car, emptyLayout());
    for (let i = 0; i < 30; i++) jumping.step();
    const p = jumping.entityPosition(jumping.entities.find((e) => e.role === 'starter') as SimEntity);
    expect(jumping.nudge(0, 'stomp', Math.round(p.x * 1000), Math.round(p.z * 1000), 0)).toBe('ok');
    applyNow(jumping);
    expect(speed(jumping.entities.find((e) => e.role === 'starter') as SimEntity).y, '점프는 그대로').toBeGreaterThan(1.8);
    jumping.dispose();
  });

  test('켜진 적 있는 선풍기는 입김 쪽으로 45°까지 돌고 6초 동안 다시 돌며, 켜지지 않은 선풍기에는 통하지 않는다', async () => {
    const R = await rapier();
    const alone = layoutOf([{ kind: 'fan', gx: 0, gz: 8, yMm: 0, rot: 0 }]);
    const layout = layoutOf([
      { kind: 'fan', gx: 0, gz: 8, yMm: 0, rot: 0 },
      { kind: 'ping_pong_ball', gx: 8, gz: 4, yMm: 0, rot: 0 },
    ]);
    const roll = (z: number) => withStarter('candle_out', { kind: 'bowling_ball', position: vec(-1.5, 0, z), rot: 0, velocity: vec(1.5, 0, 0) });
    const wind = (sim: RunSim) => sim.isRunning(part(sim, 1));
    const off = scene(R, roll(3.2), alone);
    for (let i = 0; i < 90; i++) off.step();
    expect([part(off, 1).active, off.checkNudge(0, 'puff', -400, 2000, 0)], '켜지지 않은 선풍기').toEqual([false, 'miss']);
    off.dispose();
    for (const [rot, turned] of [[1, 1], [2, 2], [5, 3], [20, 21]] as const) {
      const sim = scene(R, roll(2), layout);
      while (!part(sim, 1).active) sim.step();
      for (let i = 0; i < 400; i++) sim.step();
      const fan = part(sim, 1);
      expect(wind(sim), '6초가 지나 멈춤').toBe(false);
      expect(sim.checkNudge(0, 'stomp', 900, 2500, 0), '점프는 통하지 않음').toBe('miss');
      const a = (rot * Math.PI) / 12;
      const [xMm, zMm] = [Math.round((0.15 - Math.cos(a) * 1.0) * 1000), Math.round((2 + Math.sin(a) * 1.0) * 1000)];
      expect(sim.nudge(0, 'puff', xMm, zMm, rot), `입김 ${rot}`).toBe('ok');
      const events = applyNow(sim);
      expect(events.map((e) => e.type)).toEqual(['nudge', 'device']);
      const t = (turned * Math.PI) / 12;
      const { body } = fan.bodies[0];
      near(rotateByQuat(vec(1, 0, 0), body.rotation()), vec(Math.cos(t), 0, -Math.sin(t)), `입김 ${rot} 뒤의 방향`, 5);
      near(body.translation(), vec(Math.cos(t) * 0.15, 0, 2 - Math.sin(t) * 0.15), '제자리에서 돎', 5);
      const from = sim.tick;
      while (wind(sim)) sim.step();
      expect(sim.tick - from, '다시 도는 시간').toBe(361);
      sim.dispose();
    }
    const toward = scene(R, roll(2), layout);
    while (!part(toward, 1).active) toward.step();
    for (let i = 0; i < 400; i++) toward.step();
    const ball = part(toward, 2);
    const from = toward.entityPosition(ball);
    expect(from.x, '돌리기 전에는 바람이 비껴감').toBeCloseTo(2, 2);
    expect(toward.aimPuff(-700, 2400, 1), '조준도 선풍기를 향함').toBe(2);
    expect(toward.nudge(0, 'puff', -700, 2400, 2)).toBe('ok');
    for (let i = 0; i < 120; i++) toward.step();
    expect(toward.entityPosition(ball).x - from.x, '돌린 쪽의 탁구공이 바람에 밀림').toBeGreaterThan(0.3);
    toward.dispose();
  });

  test('같은 틱에 쓰면 부른 순서와 상관없이 번호 순서로 모두 적용된다', async () => {
    const R = await rapier();
    const layout = layoutOf([{ kind: 'toy_car', gx: 2, gz: 8, yMm: 0, rot: 0 }]);
    const acts: [number, NudgeKind, number, number, number][] = [
      [2, 'puff', -500, 2000, 0],
      [0, 'stomp', 700, 2100, 0],
      [3, 'puff', 500, 2800, 6],
    ];
    const outcomes = [acts, [...acts].reverse()].map((order) => {
      const sim = scene(R, ball, layout);
      for (let i = 0; i < 40; i++) sim.step();
      for (const a of order) expect(sim.nudge(...a)).toBe('ok');
      const events = sim.step();
      expect(events.flatMap((e) => (e.type === 'nudge' ? [e.nudge.player] : [])), '이벤트 순서').toEqual([0, 2, 3]);
      return finish(sim);
    });
    expect(outcomes[0].nudges.map((n) => [n.tick, n.player])).toEqual([[40, 0], [40, 2], [40, 3]]);
    same(outcomes[1], outcomes[0], '부른 순서만 다름');
    same(simulate(R, ball, layout, { nudges: [...outcomes[0].nudges].reverse() }), outcomes[0], '기록 순서만 다름');
  });

  test('성공한 뒤에는 쓸 수 없다', async () => {
    const R = await rapier();
    const s = M1_SOLUTIONS[0];
    const sim = scene(R, goal(s.goal), s.layout);
    while (sim.successTick === null) sim.step();
    const p = sim.focusPoint();
    expect(sim.checkNudge(0, 'stomp', Math.round(p.x * 1000), Math.round(p.z * 1000), 0)).toBe('closed');
    expect(finish(sim).endTick).toBe((sim.successTick ?? 0) + SUCCESS_TAIL);
  });
});

describe('IV-5 연쇄와 판정', () => {
  const ball = withStarter('candle_out', still('bowling_ball', vec(0, 0, 2)));

  test('개입으로 움직인 부품은 한 번씩 연쇄에 들어가고, 원인은 사람에게 가장 가까운 연쇄 물체다', async () => {
    const R = await rapier();
    const layout = layoutOf([
      { kind: 'domino_set', gx: 5, gz: 8, yMm: 0, rot: 0 },
      { kind: 'book', gx: 5, gz: 10, yMm: 0, rot: 0 },
    ]);
    const alone = simulate(R, ball, layout);
    expect(alone.stages).toBe(0);
    const o = simulate(R, ball, layout, { nudges: [{ tick: 10, player: 0, kind: 'puff', xMm: 200, zMm: 2100, rot: 0 }] });
    expect(chainKeys(o)).toEqual(['starter', 'part:1', 'part:2']);
    expect(o.stages).toBe(2);
    expect(o.chain.slice(1).map((c) => c.cause)).toEqual([o.chain[0].entity, o.chain[0].entity]);
    expect(o.chain[1].tick).toBeLessThanOrEqual(12);
    expect(o.breakPoint?.key).toBe(o.chain[o.chain.length - 1].key);
  });

  test('맞은 오리는 울고 자동차는 달리며, 연쇄에 든 오리는 30틱이 지나야 다시 운다', async () => {
    const R = await rapier();
    const layout = layoutOf([
      { kind: 'squeaky_duck', gx: 3, gz: 8, yMm: 0, rot: 0 },
      { kind: 'toy_car', gx: 2, gz: 10, yMm: 0, rot: 0 },
    ]);
    const hit = (player: number, tick: number, xMm: number): NudgeRecord => ({ tick, player, kind: 'stomp', xMm, zMm: 2200, rot: 0 });
    const sounds = (nudges: NudgeRecord[], until: number) => {
      const sim = new RunSim(R, ball, layout, { nudges, endless: true });
      const log: { tick: number; type: string }[] = [];
      while (sim.tick < until) for (const e of sim.step()) if (e.type === 'squeak' || e.type === 'device') log.push({ tick: sim.tick, type: e.type });
      sim.dispose();
      return log;
    };
    const first = sounds([hit(0, 5, 600)], 9);
    expect(first.map((e) => e.type).sort()).toEqual(['device', 'squeak']);
    const squeaks = (tick: number) => sounds([hit(0, 5, 600), hit(1, tick, 600)], tick + 1).filter((e) => e.type === 'squeak' && e.tick > tick).length;
    expect(squeaks(20), '30틱 안').toBe(0);
    expect(squeaks(40), '30틱 뒤').toBe(1);
  });

  test('더한 속도는 충격으로 세지 않는다', async () => {
    const R = await rapier();
    const drop = withStarter('wake_grandpa', still('bowling_ball', vec(2, 0, 1.125)));
    const layout = layoutOf([{ kind: 'book', gx: 8, gz: 8, yMm: 1900, rot: 0 }]);
    const wake = (nudges: NudgeRecord[]) => {
      const sim = new RunSim(R, drop, layout, { nudges, endless: true });
      const book = part(sim, 1);
      book.active = true;
      const tick = nudges[0]?.tick ?? 0;
      while (sim.tick < tick) sim.step();
      const fall = speed(book).y;
      const events = sim.step();
      const after = speed(book).y;
      const result = { fall, jump: after - fall, awake: sim.props.grandpa, impacts: events.filter((e) => e.type === 'impact' && e.entity === book.index).length };
      sim.dispose();
      return result;
    };
    const stomps = [0, 1].map((player): NudgeRecord => ({ tick: 26, player, kind: 'stomp', xMm: 2050, zMm: 2000, rot: 0 }));
    const r = wake(stomps);
    expect(r.fall, '3 m/s보다 빠르게 떨어짐').toBeLessThan(-3);
    expect(r.jump, '충격으로 세면 깨는 변화').toBeGreaterThan(2);
    expect(r).toMatchObject({ awake: false, impacts: 0 });
  });
});

describe('IV-2·IV-4 마지막 기회', () => {
  test('쓰지 않은 창은 결과에 남지 않는다', async () => {
    const R = await rapier();
    const cases = [
      ...M1_SOLUTIONS.map((s) => ({ name: s.name, goal: s.goal, layout: s.layout })),
      ...GOALS.map((g) => ({ name: `빈 배치 ${g.id}`, goal: g.id, layout: emptyLayout() })),
      ...WEAK_LAYOUTS,
    ];
    for (const c of cases) {
      const plain = simulate(R, goal(c.goal), c.layout);
      for (const wait of [true, false]) {
        const sim = untilWindow(new RunSim(R, goal(c.goal), c.layout, { players: 4 }));
        const opens = !plain.success && c.layout.placements.length > 0;
        expect(sim.lastChance, `${c.name} 창`).toBe(opens ? LAST_CHANCE_TICKS : null);
        const tick = sim.tick;
        let steps = 0;
        if (!wait) sim.endLastChance();
        while (!sim.finished) {
          expect(sim.step()).toEqual([]);
          expect(sim.tick).toBe(tick);
          steps++;
        }
        expect(steps, `${c.name} 기다린 틱`).toBe(opens && wait ? LAST_CHANCE_TICKS : 0);
        same(finish(sim), plain, c.name);
      }
    }
  });

  test('개입하면 창이 닫히고 이어서 돌며, 기회가 남은 사람이 있으면 또 열린다', async () => {
    const R = await rapier();
    const { layout, goal: id } = WEAK_LAYOUTS[5];
    const sim = untilWindow(new RunSim(R, goal(id), layout, { players: 2 }));
    const opened = sim.tick;
    for (let i = 0; i < 100; i++) sim.step();
    const at = (e: SimEntity) => sim.entityPosition(e);
    const starter = sim.entities.find((e) => e.role === 'starter') as SimEntity;
    const act = (player: number) => sim.nudge(player, 'stomp', Math.round(at(starter).x * 1000) + 200, Math.round(at(starter).z * 1000), 0);
    expect(act(0)).toBe('ok');
    sim.endLastChance();
    expect(sim.finished, '개입이 끝내기보다 먼저').toBe(false);
    sim.step();
    expect([sim.lastChance, sim.tick], '이어서 돎').toEqual([null, opened + 1]);
    untilWindow(sim);
    expect(sim.lastChance, '남은 한 사람').toBe(LAST_CHANCE_TICKS);
    expect(sim.tick - opened, '정지 틱을 처음부터 다시 셈').toBeGreaterThanOrEqual(QUIET_HOLD);
    expect(act(1)).toBe('ok');
    sim.step();
    untilWindow(sim);
    expect([sim.finished, sim.lastChance], '모두 쓰면 창 없이 끝남').toEqual([true, null]);
    const o = finish(sim);
    expect(o.nudges.map((n) => [n.tick, n.player])).toEqual([[opened, 0], [o.nudges[1].tick, 1]]);
    same(simulate(R, goal(id), layout, { nudges: o.nudges }), o, '창에서 쓴 기록의 재생');
    const again = new RunSim(R, goal(id), layout, { players: 2 });
    const ball = again.entityPosition(again.entities.find((e) => e.role === 'starter') as SimEntity);
    expect([0, 1].map((player) => again.checkNudge(player, 'stomp', Math.round(ball.x * 1000), Math.round(ball.z * 1000), 0)), '다시 작동하면 모두 새 기회').toEqual(['ok', 'ok']);
    again.dispose();
  });

  test('창에서 쓰든 그 전에 쓰든 적용되는 순간 정지 틱을 처음부터 다시 센다', async () => {
    const R = await rapier();
    const { layout, goal: id } = WEAK_LAYOUTS[5];
    const quiet = (sim: RunSim) => (sim as unknown as { quietTicks: number }).quietTicks;
    const opened = untilWindow(new RunSim(R, goal(id), layout, { players: 1 }));
    const early = new RunSim(R, goal(id), layout, { players: 1 });
    while (quiet(early) < QUIET_HOLD - 5) early.step();
    expect([opened.lastChance, early.lastChance]).toEqual([LAST_CHANCE_TICKS, null]);
    for (const sim of [opened, early]) {
      const starter = sim.entityPosition(sim.entities.find((e) => e.role === 'starter') as SimEntity);
      expect(quiet(sim)).toBeGreaterThanOrEqual(QUIET_HOLD - 5);
      expect(sim.nudge(0, 'stomp', Math.round(starter.x * 1000), Math.round(starter.z * 1000), 0)).toBe('ok');
      applyNow(sim);
      expect(quiet(sim)).toBe(0);
      sim.dispose();
    }
  });

  test('전원이 굳었거나 빈 배치면 창이 없고, 굳은 몸만 있어도 남은 사람이 있으면 열린다', async () => {
    const R = await rapier();
    const bodies: FrozenBody[] = [0, 1].map((player) => ({ player, pose: 'pillar', gx: -4 + player * 6, gz: 12, yMm: 0, rot: 0 }));
    const opens = (layout: Layout, players: number) => {
      const sim = untilWindow(new RunSim(R, goal('candle_out'), layout, { players }));
      const open = sim.lastChance !== null;
      sim.dispose();
      return open;
    };
    expect(opens(layoutOf([], bodies), 2), '전원 굳음').toBe(false);
    expect(opens(layoutOf([], bodies), 3), '한 명 남음').toBe(true);
    expect(opens(emptyLayout(), 4), '빈 배치').toBe(false);
  });

  test('최대 틱에서도 창이 열리고, 개입마다 720틱까지 더 돈다', async () => {
    const R = await rapier();
    const { layout, goal: id } = ENDLESS_ROLL;
    const plain = simulate(R, goal(id), layout);
    expect(plain.endTick).toBe(MAX_TICKS);
    const late = new RunSim(R, goal(id), layout, { players: 4 });
    while (late.tick < MAX_TICKS - 5) late.step();
    const act = (sim: RunSim, player: number) => {
      const p = sim.entities.filter((e) => e.active).map((e) => sim.entityPosition(e)).find((q) => q.y < 1) as Vec3;
      return sim.nudge(player, 'stomp', Math.round(p.x * 1000) + 100, Math.round(p.z * 1000), 0);
    };
    expect(act(late, 0), '창이 열리기 전').toBe('ok');
    untilWindow(late);
    expect(late.tick, '2,400틱에 잘리지 않음').toBeGreaterThan(MAX_TICKS);
    expect(late.tick).toBeLessThanOrEqual(MAX_TICKS - 5 + NUDGE_EXTRA_TICKS);
    late.endLastChance();
    const o = finish(late);
    same(simulate(R, goal(id), layout, { nudges: o.nudges }), o, '창 없이 최대 틱 직전에 쓴 기록의 재생');
    const all = untilWindow(new RunSim(R, goal(id), layout, { players: 4 }));
    expect(all.tick).toBe(MAX_TICKS);
    for (let player = 0; player < 4; player++) {
      expect(act(all, player), `P${player + 1}`).toBe('ok');
      all.step();
      untilWindow(all);
    }
    expect(finish(all).endTick).toBeLessThanOrEqual(MAX_TICKS + 4 * NUDGE_EXTRA_TICKS);
  });

  test('조건에 어긋난 기록은 건너뛰고 해시도 그대로다', async () => {
    const R = await rapier();
    const { layout, goal: id } = WEAK_LAYOUTS[5];
    const plain = simulate(R, goal(id), layout);
    const bad = (tick: number, xMm: number): NudgeRecord => ({ tick, player: 0, kind: 'puff', xMm, zMm: 0, rot: 0 });
    for (const nudges of [[], [bad(3, 0)], [bad(plain.endTick, 0)], [bad(plain.endTick + 50, 0)], [bad(-1, 4700)]]) same(simulate(R, goal(id), layout, { nudges }), plain, JSON.stringify(nudges));
  });
});

describe('IV-3 같은 기록은 같은 결과', () => {
  test('해시에는 누가 어디서 무엇을 했는지도 들어간다', async () => {
    const R = await rapier();
    const ball = withStarter('candle_out', still('bowling_ball', vec(0, 0, 2)));
    const hashes = [[0, 'puff', -500, 2000, 0], [1, 'puff', -500, 2000, 0], [0, 'stomp', -500, 2000, 0], [0, 'puff', -501, 2000, 0], [0, 'puff', -500, 2001, 0], [0, 'puff', -500, 2000, 1]].map((act) => {
      const sim = new RunSim(R, ball, emptyLayout(), { players: 2 });
      const before = sim.hash();
      expect(sim.nudge(...(act as [number, NudgeKind, number, number, number]))).toBe('ok');
      applyNow(sim);
      const hash = sim.hash();
      sim.dispose();
      return [before, hash];
    });
    expect(new Set(hashes.map(([before]) => before)).size, '쓰기 전').toBe(1);
    expect(new Set(hashes.flat()).size, '적용 직후(위치는 아직 같음)').toBe(7);
  });

  test('무작위로 쓴 개입을 기록으로 다시 돌리면 모두 같다', async () => {
    const R = await rapier();
    let seed = 11;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let used = 0;
    for (const w of [...WEAK_LAYOUTS, ...M1_SOLUTIONS]) {
      const sim = new RunSim(R, goal(w.goal), w.layout, { players: 4 });
      while (!sim.finished) {
        if (rand() < 0.02) {
          const p = sim.focusPoint();
          const xMm = Math.round((p.x + (rand() - 0.5) * 2) * 1000);
          const zMm = Math.round((p.z + (rand() - 0.5) * 2) * 1000);
          const facing = Math.floor(rand() * 24);
          if (rand() < 0.5) sim.nudge(Math.floor(rand() * 4), 'puff', xMm, zMm, sim.aimPuff(xMm, zMm, facing));
          else sim.nudge(Math.floor(rand() * 4), 'stomp', xMm, zMm, facing);
        }
        sim.step();
      }
      const o = finish(sim);
      used += o.nudges.length;
      same(simulate(R, goal(w.goal), w.layout, { nudges: o.nudges }), o, w.name);
      if (o.nudges.length > 0) expect(simulate(R, goal(w.goal), w.layout).hash, `${w.name} 개입 없이`).not.toBe(o.hash);
    }
    expect(used).toBeGreaterThanOrEqual(20);
  });
});

describe('IV-6 부품 없이는 이길 수 없다', () => {
  test('빈 배치에서 시작 물체를 네 번까지 건드려도 성공하지 않고 창도 열리지 않는다', async () => {
    const R = await rapier();
    let seed = 3;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const fouls: Record<string, number> = {};
    for (const g of GOALS) {
      for (let i = 0; i < 100; i++) {
        const sim = new RunSim(R, g, emptyLayout(), { players: 4 });
        const starter = sim.entities.find((e) => e.role === 'starter') as SimEntity;
        const ticks = Array.from({ length: 1 + (i % 4) }, () => Math.floor(rand() * 300)).sort((a, b) => a - b);
        let player = 0;
        let foul = 0;
        while (!sim.finished) {
          while (player < ticks.length && sim.tick >= ticks[player]) {
            const p = sim.entityPosition(starter);
            const a = rand() * Math.PI * 2;
            const xMm = Math.round((p.x - Math.cos(a) * 0.6) * 1000);
            const zMm = Math.round((p.z + Math.sin(a) * 0.6) * 1000);
            sim.nudge(player, rand() < 0.7 ? 'puff' : 'stomp', xMm, zMm, rotToward(Math.cos(a), -Math.sin(a)));
            player++;
          }
          foul += sim.step().filter((e) => e.type === 'foul').length;
          expect(sim.lastChance).toBeNull();
        }
        expect(sim.outcome?.success, `${g.id} ${i}`).toBe(false);
        expect(foul).toBeLessThanOrEqual(1);
        fouls[g.id] = (fouls[g.id] ?? 0) + foul;
        sim.dispose();
      }
    }
    expect(fouls.tv_on, 'TV 버튼까지 간 공은 반칙').toBeGreaterThan(0);
  });

  test('반칙 뒤에도 쓰러진 촛불은 그대로라서, 부품이 연쇄에 들어오면 그때 판정한다', async () => {
    const R = await rapier();
    const beside = withStarter('candle_out', still('bowling_ball', vec(3.2, 0.75, -3.25)));
    const layout = layoutOf([{ kind: 'book', gx: 17, gz: -8, yMm: 0, rot: 0 }]);
    const sim = new RunSim(R, beside, layout, { players: 2 });
    const starter = sim.entities.find((e) => e.role === 'starter') as SimEntity;
    const seen: { tick: number; type: string }[] = [];
    const advance = (ticks: number) => {
      for (let i = 0; i < ticks && !sim.finished; i++) for (const e of sim.step()) if (e.type === 'foul' || e.type === 'prop' || e.type === 'goal') seen.push({ tick: sim.tick, type: e.type });
    };
    expect(sim.nudge(0, 'puff', 2800, -3250, 0)).toBe('ok');
    advance(150);
    expect(seen.map((e) => e.type), '공이 촛불을 쓰러뜨림').toEqual(['foul']);
    expect([sim.props.candle, sim.stages]).toEqual([false, 0]);
    const [a, b] = [sim.entityPosition(starter), sim.entityPosition(part(sim, 1))];
    expect(sim.nudge(1, 'stomp', Math.round((a.x + b.x) * 500), Math.round((a.z + b.z) * 500), 0)).toBe('ok');
    const from = sim.tick;
    advance(10);
    expect(seen.map((e) => e.type)).toEqual(['foul', 'prop', 'goal']);
    expect(seen[2].tick - from, '책이 움직인 틱에 판정').toBeLessThanOrEqual(3);
    expect(finish(sim)).toMatchObject({ success: true, stages: 1, reason: 'tilt' });
  });
});
