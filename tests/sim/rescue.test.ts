// 개입이 결과를 바꾸는 배치 검사 (IV-8: 살리기, 망치기, 창에서 쓰기, 서는 자리와 방향의 여유)
import { describe, expect, test } from 'vitest';
import { obstaclesFor } from '../../src/game/characters';
import { GOALS } from '../../src/sim/data/goals';
import { LIVING_ROOM as ROOM } from '../../src/sim/data/livingRoom';
import { NUDGE_KINDS } from '../../src/sim/nudge';
import { loadRapier } from '../../src/sim/rapier';
import { RunSim, simulate } from '../../src/sim/run';
import { RESCUES, type Rescue } from '../fixtures/m2-rescues';

const BODY = 0.28;

function goalOf(rescue: Rescue) {
  const goal = GOALS.find((g) => g.id === rescue.goal);
  if (!goal) throw new Error(rescue.goal);
  return goal;
}

function canStand(rescue: Rescue, xMm: number, zMm: number): boolean {
  const [x, z] = [xMm / 1000, zMm / 1000];
  const inRoom = x >= ROOM.minX + BODY && x <= ROOM.maxX - BODY && z >= ROOM.minZ + BODY && z <= ROOM.maxZ - BODY;
  return inRoom && obstaclesFor(goalOf(rescue)).every((o) => x <= o.minX - BODY || x >= o.maxX + BODY || z <= o.minZ - BODY || z >= o.maxZ + BODY);
}

describe('IV-8 개입이 결과를 바꾸는 배치', () => {
  test('살리는 것은 종류마다, 창에서 살리는 것, 여유 있는 것, 망치는 것이 하나 이상 있다', () => {
    const kinds = (list: Rescue[]) => new Set(list.map((r) => r.nudge.kind));
    const saved = RESCUES.filter((r) => r.effect === 'saved');
    expect(kinds(saved)).toEqual(new Set(NUDGE_KINDS));
    expect(saved.some((r) => r.inWindow && r.sure)).toBe(true);
    expect(RESCUES.some((r) => r.effect === 'spoiled')).toBe(true);
  });

  test.each(RESCUES.map((r) => [r.name, r] as const))('%s', async (_name, rescue) => {
    const R = await loadRapier();
    const goal = goalOf(rescue);
    const { kind, xMm, zMm, rot, tick } = rescue.nudge;
    expect(canStand(rescue, xMm, zMm), '설 수 있는 자리').toBe(true);
    const alone = simulate(R, goal, rescue.layout);
    const helped = simulate(R, goal, rescue.layout, { nudges: [rescue.nudge] });
    expect([alone.success, helped.success], '가만히 둔 결과와 개입한 결과').toEqual([rescue.effect === 'spoiled', rescue.effect === 'saved']);
    expect(helped.nudges).toEqual([rescue.nudge]);

    const live = new RunSim(R, goal, rescue.layout, { players: 1 });
    while (live.tick < tick || (rescue.inWindow && live.lastChance === null)) live.step();
    expect([live.tick, live.lastChance !== null], '기록된 틱과 창').toEqual([tick, rescue.inWindow]);
    if (rescue.inWindow) expect(alone.endTick).toBe(tick);
    expect(live.nudge(0, kind, xMm, zMm, rot)).toBe('ok');
    const played = live.runToEnd();
    expect([played.hash, played.endTick, played.stages]).toEqual([helped.hash, helped.endTick, helped.stages]);
    live.dispose();
  });

  test('IV-12 창의 끊김 표시는 개입이 통하는 물체를 가리킨다 (지나간 경사로가 아니라 공, 켜진 선풍기는 그대로)', async () => {
    const R = await loadRapier();
    const at = (kind: string) => {
      const rescue = RESCUES.find((r) => r.inWindow && r.nudge.kind === kind) as Rescue;
      const sim = new RunSim(R, goalOf(rescue), rescue.layout, { players: 1 });
      while (sim.lastChance === null) sim.step();
      const last = sim.entities[sim.chain[sim.chain.length - 1].entity];
      const points = { last: last.kind, stuck: sim.stuckPoint(), focus: sim.focusPoint(), ball: sim.entityPosition(sim.entities[sim.chain[0].entity]) };
      sim.dispose();
      return points;
    };
    const ramp = at('stomp');
    expect(ramp.last).toBe('ramp');
    expect(ramp.stuck).toEqual(ramp.ball);
    expect(ramp.stuck).not.toEqual(ramp.focus);
    const fan = at('puff');
    expect(fan.last).toBe('fan');
    expect(fan.stuck).toEqual(fan.focus);
  });

  test.each(RESCUES.filter((r) => r.sure).map((r) => [r.name, r] as const))('%s: 자리 ±0.3 m, 방향 ±15°의 27가지에서 모두 성공한다', async (_name, rescue) => {
    const R = await loadRapier();
    const missed: string[] = [];
    for (const dx of [-300, 0, 300]) {
      for (const dz of [-300, 0, 300]) {
        const [xMm, zMm] = [rescue.nudge.xMm + dx, rescue.nudge.zMm + dz];
        expect(canStand(rescue, xMm, zMm), `${dx} ${dz} 설 수 있는 자리`).toBe(true);
        for (const turn of [23, 0, 1]) {
          const nudge = { ...rescue.nudge, xMm, zMm, rot: (rescue.nudge.rot + turn) % 24 };
          if (!simulate(R, goalOf(rescue), rescue.layout, { nudges: [nudge] }).success) missed.push(`${dx} ${dz} ${turn}`);
        }
      }
    }
    expect(missed).toEqual([]);
  });
});
