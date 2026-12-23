// AC-15 성능 테스트 (서로 부딪히는 동적 바디 150개, 2400틱)
import { expect, test } from 'vitest';
import { RunSim } from '../../src/sim/run';
import { goal, layoutOf, rapier } from './helpers';

test('AC-15 동적 바디 150개를 2400틱 돌려도 틱당 평균 16ms 이하다', async () => {
  const R = await rapier();
  const placements = [];
  for (let col = 0; col < 30; col++) {
    const gx = -10 + (col % 6) * 2;
    const gz = 3 + Math.floor(col / 6) * 2;
    for (let level = 0; level < 5; level++) placements.push({ kind: 'book' as const, gx, gz, yMm: 400 + level * 350 + (col % 3) * 40, rot: (col * 5) % 24 });
  }
  const sim = new RunSim(R, goal('wake_grandpa'), layoutOf(placements), { endless: true });
  const books = sim.entities.filter((e) => e.kind === 'book').length;
  const start = performance.now();
  for (let i = 0; i < 2400; i++) sim.step();
  const avgMs = (performance.now() - start) / 2400;
  sim.dispose();
  console.log(`PERF bodies=${books} ticks=2400 avgMs=${avgMs.toFixed(3)}`);
  expect(books).toBe(150);
  expect(avgMs).toBeLessThan(16);
});
