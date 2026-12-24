// PT-4·HD-1·PO-3~PO-7 굳은 몸 테스트 (인원 검증, 같은 결과 반복, 네 자세가 저마다 하는 일)
import { describe, expect, test } from 'vitest';
import type { GoalDef, StarterDef } from '../../src/sim/data/goals';
import { POSE_ORDER, type PartKind, type PoseKind } from '../../src/sim/data/parts';
import { rotateYaw, vec } from '../../src/sim/math';
import { validateLayout, type FrozenBody, type Layout, type Placement } from '../../src/sim/layout';
import { RunSim, simulate, type SimEntity } from '../../src/sim/run';
import { FOUR_BODIES, FOUR_POSES } from '../fixtures/party-layouts';
import { chainKeys, goal, layoutOf, rapier, withStarter } from './helpers';

const candle = goal('candle_out');

const frozen = (pose: PoseKind) => (player: number, gx: number, gz: number, rot = 0): FrozenBody => ({ player, pose, gx, gz, yMm: 0, rot });
const pillar = frozen('pillar');
const bumper = frozen('bumper');
const curl = frozen('curl');
const part = (kind: PartKind, gx: number, gz: number, rot = 0): Omit<Placement, 'id'> => ({ kind, gx, gz, yMm: 0, rot });
const thrown = (kind: PartKind, at: [number, number, number], speed: [number, number]): StarterDef => ({ kind, position: vec(...at), rot: 0, velocity: vec(speed[0], 0, speed[1]) });
const LAST_TICK = 2400;

interface Moment {
  tick: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
}

interface Watched {
  path: Moment[];
  launches: { tick: number; by: string }[];
  pushes: Record<string, number>;
  keys: string[];
  endTick: number;
}

async function watch(g: GoalDef, layout: Layout, key = 'starter'): Promise<Watched> {
  const sim = new RunSim(await rapier(), g, layout);
  try {
    const { body } = (sim.entities.find((e) => e.key === key) as SimEntity).bodies[0];
    const path: Moment[] = [];
    const launches: Watched['launches'] = [];
    while (!sim.finished) {
      for (const event of sim.step()) if (event.type === 'launch') launches.push({ tick: sim.tick, by: sim.entities[event.entity].key });
      const { x, y, z } = body.translation();
      const v = body.linvel();
      path.push({ tick: sim.tick, x, y, z, vx: v.x, vz: v.z, speed: Math.hypot(v.x, v.z) });
    }
    const pushes = Object.fromEntries(sim.entities.filter((e) => e.launch).map((e) => [e.key, e.pushes]));
    return { path, launches, pushes, keys: chainKeys(sim.outcome!), endTick: sim.tick };
  } finally {
    sim.dispose();
  }
}

const away = (a: Moment, b: Moment) => Math.hypot(a.x - b.x, a.z - b.z);

function oneMetreAfter(seen: Watched): Moment | undefined {
  const from = seen.path.find((m) => m.tick >= (seen.launches[0]?.tick ?? Infinity));
  return from && seen.path.find((m) => m.tick > from.tick && away(m, from) >= 1);
}

function offCourse(m: Moment, rot: number): number {
  const f = rotateYaw(vec(1, 0, 0), rot);
  return (Math.acos(Math.min(1, (m.vx * f.x + m.vz * f.z) / m.speed)) * 180) / Math.PI;
}

async function fall(g: GoalDef, layout: Layout): Promise<{ keys: string[]; tilts: number[] }> {
  const sim = new RunSim(await rapier(), g, layout);
  try {
    const keys = chainKeys(sim.runToEnd());
    const tilts = sim.entities.filter((e) => e.role === 'body').map((e) => {
      const { x, z } = e.bodies[0].body.rotation();
      return (Math.acos(Math.max(-1, 1 - 2 * (x * x + z * z))) * 180) / Math.PI;
    });
    return { keys, tilts };
  } finally {
    sim.dispose();
  }
}

test('PT-4 인원이 4명이면 통과하고 3명이면 넷째 몸을 거부한다', () => {
  expect(validateLayout(candle, FOUR_BODIES, 4)).toEqual({ ok: true, errors: [] });
  const three = validateLayout(candle, FOUR_BODIES, 3);
  expect(three.ok).toBe(false);
  expect(three.errors).toEqual([expect.stringContaining('body 3')]);
});

test('PT-4 두 번 돌려도, 몸 순서를 섞어도 해시가 같다', async () => {
  const R = await rapier();
  const first = simulate(R, candle, FOUR_BODIES);
  expect(first).toMatchObject({ success: true, reason: 'wind' });
  expect(simulate(R, candle, FOUR_BODIES).hash).toBe(first.hash);
  const [a, b, c, d] = FOUR_BODIES.bodies;
  for (const bodies of [[d, c, b, a], [c, a, d, b], [b, d, a, c]]) expect(simulate(R, candle, { ...FOUR_BODIES, bodies }).hash).toBe(first.hash);
});

describe('HD-1 사람 도미노', () => {
  test('첫 목표의 공이 가는 길에 넷이 줄지어 서면 차례로 넘어지고, 비켜 선 몸은 그대로 서 있다', async () => {
    const row = (gz: number) => layoutOf([], [0, 1, 2, 3].map((player) => pillar(player, -8 + player * 4, gz)));
    const hit = await fall(candle, row(-8));
    expect(hit.keys).toEqual(['starter', 'body:0', 'body:1', 'body:2', 'body:3']);
    expect(Math.min(...hit.tilts), `기울기 ${hit.tilts}`).toBeGreaterThan(45);
    const missed = await fall(candle, row(12));
    expect(missed.keys).toEqual(['starter']);
    expect(Math.max(...missed.tilts), `기울기 ${missed.tilts}`).toBeLessThan(1);
  });

  test('넘어진 몸이 도미노, 선풍기, 스프링 발판으로 연쇄를 잇는다', async () => {
    for (const [kind, gx] of [['domino_set', 0], ['fan', 1], ['spring_pad', -2]] as const) {
      const { keys, tilts } = await fall(candle, layoutOf([{ kind, gx, gz: -8, yMm: 0, rot: 0 }], [pillar(0, -5, -8)]));
      expect(keys.slice(0, 3), kind).toEqual(['starter', 'body:0', 'part:1']);
      expect(tilts[0], kind).toBeGreaterThan(45);
    }
  });

  test('달리는 자동차에도 걸려 넘어지지만 탁구공에는 넘어지지 않는다', async () => {
    const car = await fall(goal('wake_grandpa'), layoutOf([], [pillar(0, 0, 8, 18)]));
    expect(car.keys).toContain('body:0');
    expect(car.tilts[0]).toBeGreaterThan(45);
    const light = await fall(withStarter('candle_out', { kind: 'ping_pong_ball', position: vec(-4, 0, 3), rot: 0, velocity: vec(3, 0, 0) }), layoutOf([], [pillar(0, -8, 12)]));
    expect(light.keys).toContain('body:0');
    expect(light.tilts[0]).toBeLessThan(5);
  });
});

const COMING: { name: string; g: GoalDef; gx: number; gz: number }[] = [
  { name: '첫 목표의 공', g: candle, gx: -4, gz: -8 },
  { name: '볼링공', g: withStarter('candle_out', thrown('bowling_ball', [-2, 0, 2], [2.4, 0])), gx: 0, gz: 8 },
  { name: '탁구공', g: withStarter('candle_out', thrown('ping_pong_ball', [-2.5, 0, 2], [3, 0])), gx: 0, gz: 8 },
  { name: '오리', g: withStarter('candle_out', thrown('squeaky_duck', [-2.5, 0, 2], [3, 0])), gx: 0, gz: 8 },
];

describe('PO-3 배치기 몸', () => {
  test('보는 쪽으로 다시 힘차게 쳐 내고, 연쇄에는 한 번만 든다', async () => {
    for (const { name, g, gx, gz } of COMING) {
      for (const rot of [12, 13, 14, 15, 16]) {
        const seen = await watch(g, layoutOf([], [bumper(0, gx, gz, rot)]));
        const at = oneMetreAfter(seen);
        const what = `${name}, ${(rot - 12) * 15}° 돌아섬`;
        expect(at, what).toBeDefined();
        expect(at!.speed, what).toBeGreaterThan(1.8);
        expect(offCourse(at!, rot), what).toBeLessThan(10);
        expect(seen.keys.filter((k) => k === 'body:0'), what).toHaveLength(1);
      }
    }
  });

  test('길 옆 50 cm에 서서 지나가는 것을 직각으로 쳐 낸다', async () => {
    for (const { name, g, gx, gz } of COMING) {
      const seen = await watch(g, layoutOf([], [bumper(0, gx, gz - 2, 18)]));
      const at = oneMetreAfter(seen);
      expect(at, name).toBeDefined();
      expect(at!.speed, name).toBeGreaterThan(1.8);
      expect(offCourse(at!, 18), name).toBeLessThan(15);
    }
  });

  test('등에 맞은 것은 쳐 내지 않고 연쇄에도 들지 않는다', async () => {
    for (const { name, g, gx, gz } of COMING) {
      const seen = await watch(g, layoutOf([], [bumper(0, gx, gz, 0)]));
      expect(Math.max(...seen.path.map((m) => m.x)), `${name}이 등까지는 온다`).toBeGreaterThan(gx * 0.25 - 0.45);
      expect(seen.launches, name).toEqual([]);
      expect(seen.keys, name).toEqual(['starter']);
    }
  });

  test('같은 자리의 판자 벽은 볼링공을 1 m도 돌려보내지 못한다', async () => {
    for (const { name, g, gx, gz } of COMING.slice(0, 2)) {
      const { path, keys } = await watch(g, layoutOf([part('plank', gx, gz, 6)]));
      const far = path.reduce((a, b) => (b.x > a.x ? b : a));
      expect(keys, `${name}이 판자에 닿는다`).toEqual(['starter', 'part:1']);
      expect(Math.max(...path.filter((m) => m.tick > far.tick).map((m) => away(m, far))), name).toBeLessThan(1);
    }
  });
});

function fasterAfterLastPush({ path, launches }: Watched): number {
  const rest = path.filter((m) => m.tick > (launches.at(-1)?.tick ?? 0) + 1);
  return Math.max(0, ...rest.map((m, i) => m.speed - Math.min(...rest.slice(Math.max(0, i - 30), i + 1).map((q) => q.speed))));
}

describe('PO-4 끝없이 오가지 않는다', () => {
  test('마주 보고 선 둘은 세 번씩만 주고받고, 공이 점점 빨라지지 않는다', async () => {
    for (const [gap, left, right, x] of [[0.75, -1, 2, 0.125], [1, -2, 2, 0], [2, -4, 4, 0], [3, -6, 6, 0]] as const) {
      for (const kind of ['bowling_ball', 'squeaky_duck', 'ping_pong_ball'] as const) {
        const what = `${gap} m 떨어진 둘 사이의 ${kind}`;
        const seen = await watch(withStarter('candle_out', thrown(kind, [x, 0, 2], [2, 0.2])), layoutOf([], [bumper(0, left, 8, 0), bumper(1, right, 8, 12)]));
        expect(Object.keys(seen.pushes), what).toEqual(['body:0', 'body:1']);
        expect(Math.min(...Object.values(seen.pushes)), what).toBeGreaterThan(0);
        expect(Math.max(...Object.values(seen.pushes)), what).toBeLessThanOrEqual(3);
        expect(Math.max(...seen.path.map((m) => m.speed)), what).toBeLessThan(3.1);
        expect(fasterAfterLastPush(seen), what).toBeLessThan(0.3);
        if (kind !== 'ping_pong_ball') expect(seen.endTick, what).toBeLessThan(LAST_TICK);
      }
    }
  });

  test('기둥 몸과 도미노가 기대거나 꼭대기에 공이 떨어져도 멈춘다', async () => {
    for (const rot of [0, 12]) {
      for (const gx of [-6, -5, -4]) {
        const leaning = await watch(candle, layoutOf([], [pillar(0, -8, -8), bumper(1, gx, -8, rot)]));
        expect(leaning.keys, `기둥 몸 뒤 ${gx}, 각도 ${rot}`).toContain('body:0');
        expect(leaning.endTick, `기둥 몸 뒤 ${gx}, 각도 ${rot}`).toBeLessThan(LAST_TICK);
        const row = await watch(candle, layoutOf([part('domino_set', -8, -8)], [bumper(1, gx + 1, -8, rot)]));
        expect(row.keys, `도미노 뒤 ${gx + 1}, 각도 ${rot}`).toContain('part:1');
        expect(row.endTick, `도미노 뒤 ${gx + 1}, 각도 ${rot}`).toBeLessThan(LAST_TICK);
      }
    }
    for (const kind of ['bowling_ball', 'squeaky_duck', 'ping_pong_ball'] as const) {
      const dropped = await watch(withStarter('candle_out', thrown(kind, [0, 2.4, 2], [0, 0])), layoutOf([], [bumper(0, 0, 8)]));
      expect(dropped.endTick, `꼭대기에 떨어진 ${kind}`).toBeLessThan(LAST_TICK);
    }
  });

  test('둘 사이의 공 몸도, 배와 등으로 달려드는 자동차도 멈춘다', async () => {
    for (const half of [3, 4, 6]) {
      const seen = await watch(withStarter('candle_out', thrown('bowling_ball', [0.5 - half / 4, 0, 2], [2.5, 0])), layoutOf([], [bumper(0, -half, 8, 0), bumper(1, half, 8, 12), curl(2, 0, 8)]));
      expect(seen.keys, `${half / 2} m 사이`).toEqual(expect.arrayContaining(['body:0', 'body:1', 'body:2']));
      expect(Math.max(...Object.values(seen.pushes)), `${half / 2} m 사이`).toBeLessThanOrEqual(3);
      expect(seen.endTick, `${half / 2} m 사이`).toBeLessThan(LAST_TICK);
    }
    for (const [side, rot, pushes] of [['배', 6, 3], ['등', 18, 0]] as const) {
      const seen = await watch(goal('wake_grandpa'), layoutOf([], [bumper(0, 0, 2, rot)]));
      expect(seen.pushes, side).toEqual({ 'body:0': pushes });
      expect(seen.endTick, side).toBeLessThan(LAST_TICK);
    }
  });

  test('배를 한 번 내미는 동안 들어온 것은 모두 쳐 내고 한 번으로 센다. 스프링 발판은 세지 않는다', async () => {
    const row = await watch(candle, layoutOf([part('domino_set', -8, -8)], [bumper(0, -8, -10, 18)]));
    expect(row.launches.length, '쳐 낸 도미노').toBeGreaterThan(3);
    expect(row.pushes).toEqual({ 'body:0': 2 });
    const pads = await watch(withStarter('candle_out', thrown('bowling_ball', [-1.5, 0.5, 2], [0, 0])), layoutOf([part('spring_pad', -6, 8), part('spring_pad', 4, 8, 12)]));
    expect(Math.min(...Object.values(pads.pushes)), `발판이 쏜 횟수 ${JSON.stringify(pads.pushes)}`).toBeGreaterThan(3);
  });
});

describe('PO-5 공 몸', () => {
  const beside = (kind: PartKind, speed: number) => withStarter('candle_out', thrown(kind, [-2.5, 0, 2], [speed, 0]));
  const moved = ({ path }: Watched) => Math.max(...path.map((m) => away(m, path[0])));

  test('아무도 안 건드리면 제자리, 볼링공에는 굴러가고 탁구공에는 꿈쩍하지 않는다', async () => {
    const still = await watch(candle, layoutOf([], [curl(0, 0, 8)]), 'body:0');
    expect(still.endTick).toBeGreaterThan(600);
    expect(moved(still)).toBeLessThan(0.001);
    expect(still.keys).toEqual(['starter']);
    const rolled = await watch(beside('bowling_ball', 1.6), layoutOf([], [curl(0, 0, 8)]), 'body:0');
    expect(rolled.keys).toEqual(['starter', 'body:0']);
    expect(moved(rolled)).toBeGreaterThan(1);
    const light = await watch(beside('ping_pong_ball', 5), layoutOf([], [curl(0, 0, 8)]), 'body:0');
    expect(moved(light)).toBeLessThan(0.05);
  });

  test('첫 목표의 길에서 굴러가 부품과 다른 몸을 연쇄로 잇는다', async () => {
    const first = curl(0, -8, -8);
    const next: [string, Layout, string[]][] = [
      ['기둥 몸 셋', layoutOf([], [first, pillar(1, -3, -8), pillar(2, 1, -8), pillar(3, 5, -8)]), ['body:1', 'body:2', 'body:3']],
      ['도미노', layoutOf([part('domino_set', 0, -8)], [first]), ['part:1']],
      ['선풍기', layoutOf([part('fan', 1, -8)], [first]), ['part:1']],
      ['스프링 발판', layoutOf([part('spring_pad', -2, -8)], [first]), ['part:1']],
      ['배치기 몸', layoutOf([], [first, bumper(1, 0, -8, 12)]), ['body:1']],
      ['공 몸 셋', layoutOf([], [first, curl(1, -4, -8), curl(2, 0, -8), curl(3, 4, -8)]), ['body:1', 'body:2', 'body:3']],
    ];
    for (const [what, layout, then] of next) expect((await watch(candle, layout)).keys, what).toEqual(['starter', 'body:0', ...then]);
  });
});

test('PO-6 네 자세가 차례로 이어지는 배치도 두 번 돌리고 몸 순서를 섞어도 결과가 같다', async () => {
  const R = await rapier();
  expect(validateLayout(candle, FOUR_POSES, 4)).toEqual({ ok: true, errors: [] });
  const first = simulate(R, candle, FOUR_POSES);
  expect(chainKeys(first)).toEqual(['starter', 'body:0', 'body:1', 'body:2', 'body:3']);
  const [a, b, c, d] = FOUR_POSES.bodies;
  for (const bodies of [[a, b, c, d], [d, c, b, a], [c, a, d, b], [b, d, a, c]]) {
    const again = simulate(R, candle, { ...FOUR_POSES, bodies });
    expect(again).toMatchObject({ hash: first.hash, endTick: first.endTick });
    expect(chainKeys(again)).toEqual(chainKeys(first));
  }
});

describe('PO-7 자세마다 그 자세만 되는 일이 있다', () => {
  const grandpa = { ...goal('wake_grandpa'), starter: thrown('bowling_ball', [0.5, 0, 1.125], [2, 0]) };
  const table = withStarter('candle_out', thrown('bowling_ball', [0, 0, 3.4], [0, -3]));
  const cases: { pose: PoseKind; what: string; g: GoalDef; at: [number, number, number]; parts: Omit<Placement, 'id'>[]; reaches: string }[] = [
    { pose: 'pillar', what: '안락의자의 할아버지', g: grandpa, at: [10, 5, 5], parts: [], reaches: 'goal' },
    { pose: 'slope', what: '커피 테이블 위의 도미노', g: table, at: [1, 8, 8], parts: [{ ...part('domino_set', -2, -1, 13), yMm: 500 }], reaches: 'part:1' },
    { pose: 'bumper', what: '뒤쪽의 책', g: candle, at: [-5, -8, 14], parts: [part('book', -14, 2, 1)], reaches: 'part:1' },
    { pose: 'curl', what: '3.5 m 앞의 선풍기', g: candle, at: [-9, -7, 1], parts: [part('fan', 5, -6, 6)], reaches: 'part:1' },
  ];

  for (const { pose, what, g, at, parts, reaches } of cases) {
    test(`${pose}: ${what}`, async () => {
      const R = await rapier();
      const got = POSE_ORDER.filter((p) => {
        const layout = layoutOf(parts, [frozen(p)(0, ...at)]);
        expect(validateLayout(g, layout, 1), p).toEqual({ ok: true, errors: [] });
        const outcome = simulate(R, g, layout);
        return reaches === 'goal' ? outcome.success : chainKeys(outcome).includes(reaches);
      });
      expect(got).toEqual([pose]);
    });
  }
});
