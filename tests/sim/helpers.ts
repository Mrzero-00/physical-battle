// 시뮬레이션 테스트 공용 도우미
import { GOALS, type GoalDef, type GoalId, type StarterDef } from '../../src/sim/data/goals';
import type { FrozenBody, Layout, Placement } from '../../src/sim/layout';
import { loadRapier, type Rapier } from '../../src/sim/rapier';
import { RunSim, type RunOutcome, type SimEvent } from '../../src/sim/run';

export function rapier(): Promise<Rapier> {
  return loadRapier();
}

export function goal(id: GoalId): GoalDef {
  const found = GOALS.find((g) => g.id === id);
  if (!found) throw new Error(`goal ${id}`);
  return found;
}

export function withStarter(id: GoalId, starter: StarterDef): GoalDef {
  return { ...goal(id), starter };
}

export function layoutOf(placements: Omit<Placement, 'id'>[], bodies: FrozenBody[] = []): Layout {
  return { placements: placements.map((p, i) => ({ id: i + 1, ...p })), bodies };
}

export function run(R: Rapier, g: GoalDef, layout: Layout): { outcome: RunOutcome; events: SimEvent[] } {
  const sim = new RunSim(R, g, layout);
  const events: SimEvent[] = [];
  try {
    while (!sim.finished) events.push(...sim.step());
    return { outcome: sim.outcome as RunOutcome, events };
  } finally {
    sim.dispose();
  }
}

export function chainKeys(outcome: RunOutcome): string[] {
  return outcome.chain.map((c) => c.key);
}
