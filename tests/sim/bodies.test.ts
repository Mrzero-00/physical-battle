// PT-4·HD-1 굳은 몸 테스트 (인원 검증, 같은 결과 반복, 맞으면 넘어져서 다음으로 이어지는지)
import { describe, expect, test } from 'vitest';
import type { GoalDef } from '../../src/sim/data/goals';
import { vec } from '../../src/sim/math';
import { validateLayout, type FrozenBody, type Layout } from '../../src/sim/layout';
import { RunSim, simulate } from '../../src/sim/run';
import { FOUR_BODIES } from '../fixtures/party-layouts';
import { chainKeys, goal, layoutOf, rapier, withStarter } from './helpers';

const candle = goal('candle_out');

const pillar = (player: number, gx: number, gz: number, rot = 0): FrozenBody => ({ player, pose: 'pillar', gx, gz, yMm: 0, rot });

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
