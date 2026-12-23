// GD-5 유령이 구를 길 테스트 (빈 배치를 따로 돌린 결과와 같은지, 멈추는 곳, 점 간격, 되풀이)
import { beforeAll, describe, expect, test } from 'vitest';
import { ghostStep, traceStarter, type StarterPath } from '../../src/game/starterPath';
import { GOALS } from '../../src/sim/data/goals';
import { emptyLayout } from '../../src/sim/layout';
import { RunSim, TICK_RATE } from '../../src/sim/run';
import golden from '../fixtures/sim-golden.json';
import { rapier } from '../sim/helpers';

const [goal] = GOALS;
let path: StarterPath;

function gap(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

beforeAll(async () => {
  path = traceStarter(await rapier(), goal);
});

describe('GD-5 유령의 길', () => {
  test('모든 틱이 빈 배치의 시작 물체와 같고, 그 작동이 기록한 결과와 같다', async () => {
    const sim = new RunSim(await rapier(), goal, emptyLayout());
    const starter = sim.entities.find((e) => e.role === 'starter');
    if (!starter) throw new Error('missing starter');
    const { body } = starter.bodies[0];
    for (const [i, { position, rotation }] of path.steps.entries()) {
      if (i > 0) sim.step();
      const [p, r] = [body.translation(), body.rotation()];
      expect([position.x, position.y, position.z, rotation.x, rotation.y, rotation.z, rotation.w], `${i}틱`).toEqual([p.x, p.y, p.z, r.x, r.y, r.z, r.w]);
    }
    expect(sim.finished).toBe(true);
    const known = golden.find((g) => g.name === `빈 배치 ${goal.id}`);
    expect(sim.outcome?.hash).toBe(known?.hash);
    expect(path.steps).toHaveLength((known?.endTick ?? 0) + 1);
    sim.dispose();
  });

  test('시작 자리에서 출발해, 느려진 뒤에는 멈춘 것으로 본다', () => {
    expect(gap(path.steps[0].position, goal.starter.position)).toBeLessThan(0.3);
    const speed = (i: number) => gap(path.steps[i].position, path.steps[i - 1].position) * TICK_RATE;
    expect(speed(path.stop)).toBeGreaterThanOrEqual(0.15);
    for (let i = path.stop + 1; i < path.steps.length; i++) expect(speed(i)).toBeLessThan(0.15);
    expect(gap(path.steps[path.stop].position, path.steps[0].position)).toBeGreaterThan(5);
  });

  test('점은 길을 따라 0.25 m쯤마다 있다', () => {
    const points = [path.steps[0].position, ...path.dots];
    points.slice(1).forEach((dot, i) => expect(gap(dot, points[i])).toBeGreaterThan(0.15));
    points.slice(1).forEach((dot, i) => expect(gap(dot, points[i])).toBeLessThan(0.36));
    expect(path.dots.length).toBeGreaterThan(30);
  });

  test('2배속으로 구르고, 끝에서 0.7초 쉰 뒤 처음부터', () => {
    const at = (seconds: number) => path.steps.indexOf(ghostStep(path, seconds));
    const roll = path.stop / TICK_RATE / 2;
    expect(at(0)).toBe(0);
    expect(at(1)).toBe(TICK_RATE * 2);
    expect(at(roll + 0.01)).toBe(path.stop);
    expect(at(roll + 0.69)).toBe(path.stop);
    expect(at(roll + 0.71)).toBeLessThan(5);
  });
});
