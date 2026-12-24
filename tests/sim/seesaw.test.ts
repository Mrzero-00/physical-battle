// BP-8 시소 투석기 테스트 (떨어지는 물건을 받으면 컵 속 탁구공을 쏘는지)
import { expect, test } from 'vitest';
import type { GoalDef } from '../../src/sim/data/goals';
import { vec } from '../../src/sim/math';
import type { Layout } from '../../src/sim/layout';
import { RunSim } from '../../src/sim/run';
import { chainKeys, goal, layoutOf, rapier, withStarter } from './helpers';

async function shoot(g: GoalDef, layout: Layout): Promise<{ keys: string[]; top: number }> {
  const sim = new RunSim(await rapier(), g, layout);
  try {
    const seesaw = sim.entities.find((e) => e.kind === 'seesaw');
    const ball = seesaw?.bodies.find((b) => b.def?.role === 'ball');
    if (!ball) throw new Error('탁구공이 없음');
    let top = 0;
    while (!sim.finished) {
      sim.step();
      top = Math.max(top, ball.body.translation().y);
    }
    return { keys: chainKeys(sim.runToEnd()), top };
  } finally {
    sim.dispose();
  }
}

test('BP-8 1 m 위에서 들린 쪽에 떨어진 볼링공이 탁구공을 0.8 m 넘게 띄운다', async () => {
  for (const x of [-0.65, -0.5, -0.35]) {
    const dropped = withStarter('candle_out', { kind: 'bowling_ball', position: vec(x, 1, 3), rot: 0, velocity: vec(0.01, 0, 0) });
    const { keys, top } = await shoot(dropped, layoutOf([{ kind: 'seesaw', gx: 0, gz: 12, yMm: 0, rot: 12 }]));
    expect(keys, `${x}`).toContain('part:1');
    expect(top, `${x}`).toBeGreaterThan(0.8);
  }
});

test('BP-8 첫 목표에서 책장의 공이 떨어지는 자리에 두면 탁구공이 1.5 m 넘게 뜬다', async () => {
  for (const [gz, rot] of [[-9, 13], [-7, 11]]) {
    const { top } = await shoot(goal('candle_out'), layoutOf([{ kind: 'seesaw', gx: -13, gz, yMm: 0, rot }]));
    expect(top, `${gz}`).toBeGreaterThan(1.5);
  }
});
