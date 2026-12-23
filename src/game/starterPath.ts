// 빈 배치에서 시작 물체가 가는 길 (유령이 구를 자리와 회전, 길에 찍을 점)
import type { GoalDef } from '../sim/data/goals';
import { emptyLayout } from '../sim/layout';
import { vec, type Quat, type Vec3 } from '../sim/math';
import type { Rapier } from '../sim/rapier';
import { RunSim, TICK_RATE } from '../sim/run';

export interface PathStep {
  position: Vec3;
  rotation: Quat;
}

export interface StarterPath {
  steps: PathStep[];
  stop: number;
  dots: Vec3[];
}

const STILL_SPEED = 0.15;
const DOT_GAP = 0.25;
const GHOST_SPEED = 2;
const REST_SECONDS = 0.7;

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function traceStarter(R: Rapier, goal: GoalDef): StarterPath {
  const sim = new RunSim(R, goal, emptyLayout());
  const starter = sim.entities.find((e) => e.role === 'starter');
  if (!starter) throw new Error(`missing starter ${goal.id}`);
  const { body } = starter.bodies[0];
  const read = (): PathStep => {
    const t = body.translation();
    const r = body.rotation();
    return { position: vec(t.x, t.y, t.z), rotation: { x: r.x, y: r.y, z: r.z, w: r.w } };
  };
  const steps = [read()];
  while (!sim.finished) {
    sim.step();
    steps.push(read());
  }
  sim.dispose();
  let stop = 0;
  const dots: Vec3[] = [];
  let sinceDot = 0;
  for (let i = 1; i < steps.length; i++) if (distance(steps[i].position, steps[i - 1].position) * TICK_RATE >= STILL_SPEED) stop = i;
  for (let i = 1; i <= stop; i++) {
    const { position } = steps[i];
    sinceDot += distance(position, steps[i - 1].position);
    if (sinceDot < DOT_GAP) continue;
    sinceDot -= DOT_GAP;
    dots.push(position);
  }
  return { steps, stop, dots };
}

export function ghostStep({ steps, stop }: StarterPath, seconds: number): PathStep {
  const rate = TICK_RATE * GHOST_SPEED;
  const lap = stop / rate + REST_SECONDS;
  return steps[Math.min(stop, Math.floor((seconds % lap) * rate))];
}
