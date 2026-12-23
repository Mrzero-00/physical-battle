// PT-4 굳은 몸 4개 테스트 (인원 검증, 같은 결과 반복, 몸 순서와 무관한 해시)
import { expect, test } from 'vitest';
import { validateLayout } from '../../src/sim/layout';
import { simulate } from '../../src/sim/run';
import { FOUR_BODIES } from '../fixtures/party-layouts';
import { goal, rapier } from './helpers';

const candle = goal('candle_out');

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
