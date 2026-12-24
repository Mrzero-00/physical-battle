// IV-9 고양이 테스트 (놀라는 소리와 거리, 달아나는 방향과 시간, 다시 놀라기, 판정에서 세는 법)
import { describe, expect, test } from 'vitest';
import { GOALS, type GoalDef, type StarterDef } from '../../src/sim/data/goals';
import { PARTS, PART_ORDER, RUNNER } from '../../src/sim/data/parts';
import { LIVING_ROOM as ROOM } from '../../src/sim/data/livingRoom';
import type { Layout } from '../../src/sim/layout';
import { rotateByQuat, vec, type Vec3 } from '../../src/sim/math';
import type { NudgeKind } from '../../src/sim/nudge';
import type { Rapier } from '../../src/sim/rapier';
import { RunSim, simulate, type SimEntity, type SimEvent } from '../../src/sim/run';
import { goal, layoutOf, rapier, withStarter } from './helpers';

const TURN = Math.PI / 12;
const CAT = { kind: 'cat', yMm: 0, rot: 0 } as const;

const rolling = (x: number, z: number, speed: number): StarterDef => ({ kind: 'bowling_ball', position: vec(x, 0, z), rot: 0, velocity: vec(speed, 0, 0) });
const resting = (x: number, z: number): StarterDef => ({ kind: 'bowling_ball', position: vec(x, 0, z), rot: 0, velocity: null });

const AWAY = resting(2, 3.6);

function start(R: Rapier, g: GoalDef, layout: Layout, players = 1): RunSim {
  return new RunSim(R, g, layout, { endless: true, players });
}

function catOf(sim: RunSim): SimEntity {
  const cat = sim.entities.find((e) => e.behavior === 'runner');
  if (!cat) throw new Error('고양이가 없음');
  return cat;
}

function at(sim: RunSim): Vec3 {
  return sim.entityPosition(catOf(sim));
}

function speedOf(sim: RunSim): Vec3 {
  const v = catOf(sim).bodies[0].body.linvel();
  return vec(v.x, v.y, v.z);
}

function until(sim: RunSim, stop: (events: SimEvent[]) => boolean, limit = 600): SimEvent[] {
  for (let i = 0; i < limit; i++) {
    const events = sim.step();
    if (stop(events)) return events;
  }
  throw new Error(`${limit}틱 안에 일어나지 않음`);
}

const meowed = (events: SimEvent[]) => events.some((e) => e.type === 'meow');

function makeNoise(sim: RunSim, ...noises: { position: Vec3; range?: number; by?: number; person?: boolean }[]): SimEvent[] {
  const inner = sim as unknown as { noises: unknown[]; startleRunners(events: SimEvent[]): void };
  inner.noises.push(...noises.map((n) => ({ range: 3, by: 0, person: false, ...n })));
  const events: SimEvent[] = [];
  inner.startleRunners(events);
  return events;
}

function heading(sim: RunSim): number {
  return catOf(sim).rot;
}

describe('IV-9 고양이', () => {
  test('부품 목록의 맨 뒤, 예산 0·1·1마리, 약 3 kg, 쌓을 수 없고, 넘어지지 않는다', async () => {
    const R = await rapier();
    expect(PART_ORDER.at(-1)).toBe('cat');
    expect(GOALS.map((g) => g.budget.cat ?? 0)).toEqual([0, 1, 1]);
    for (const g of GOALS.filter((x) => x.budget.cat)) expect(Object.keys(g.budget).at(-1)).toBe('cat');
    expect(PARTS.cat.surface).toBeNull();
    const sim = start(R, withStarter('tv_on', rolling(-2, 2, 6)), layoutOf([{ ...CAT, gx: 0, gz: 8 }]));
    const { body } = catOf(sim).bodies[0];
    expect(body.mass()).toBeCloseTo(3.0, 1);
    let lowest = 1;
    const settle = () => {
      for (let i = 0; i < 180; i++) {
        sim.step();
        lowest = Math.min(lowest, rotateByQuat(vec(0, 1, 0), body.rotation()).y);
      }
    };
    settle();
    expect(catOf(sim).active, '6 m/s 볼링공에 치임').toBe(true);
    body.applyImpulseAtPoint({ x: 0, y: 0, z: 9 }, { x: at(sim).x, y: 0.28, z: at(sim).z }, true);
    settle();
    expect(lowest, '항상 서 있음').toBeGreaterThan(0.9999);
    sim.dispose();
  });

  test('3.0 m 안의 삑 소리에 놀라 연쇄에 들어가고, 밖이면 가만히 있다', async () => {
    const R = await rapier();
    const scene = (gx: number) => start(R, withStarter('tv_on', rolling(-2, 1, 2)), layoutOf([{ kind: 'squeaky_duck', gx: -5, gz: 4, yMm: 0, rot: 0 }, { ...CAT, gx, gz: 12 }]));
    const run = (gx: number) => {
      const sim = scene(gx);
      const events = until(sim, (e) => e.some((x) => x.type === 'squeak'));
      const duck = events.find((e) => e.type === 'squeak');
      if (duck?.type !== 'squeak') throw new Error('오리');
      const cat = at(sim);
      const distance = Math.sqrt((cat.x - duck.position.x) ** 2 + (cat.y - duck.position.y) ** 2 + (cat.z - duck.position.z) ** 2);
      const result = { distance, heard: meowed(events), chain: sim.chain.map((c) => [c.key, c.cause]), duck: duck.entity };
      sim.dispose();
      return result;
    };
    const near = run(3);
    const far = run(4);
    expect(near.distance).toBeLessThan(3.0);
    expect(near.distance).toBeGreaterThan(2.75);
    expect(near.heard).toBe(true);
    expect(near.chain.at(-1)).toEqual(['part:2', near.duck]);
    expect(far.distance).toBeGreaterThan(3.0);
    expect(far.distance).toBeLessThan(3.25);
    expect(far.heard).toBe(false);
  });

  test('2.0 m 안에서 연쇄 물체의 속도가 한 틱에 3.0 m/s 이상 바뀌면 놀란다', async () => {
    const R = await rapier();
    const drop = (height: number, gx: number) => {
      const sim = start(R, withStarter('tv_on', { kind: 'bowling_ball', position: vec(0, height, 2), rot: 0, velocity: null }), layoutOf([{ ...CAT, gx, gz: 8 }]));
      let strongest = 0;
      let heard = false;
      for (let i = 0; i < 90; i++) {
        const before = sim.entities.find((e) => e.role === 'starter')?.bodies[0].body.linvel().y ?? 0;
        heard = meowed(sim.step()) || heard;
        strongest = Math.max(strongest, (sim.entities.find((e) => e.role === 'starter')?.bodies[0].body.linvel().y ?? 0) - before);
      }
      sim.dispose();
      return { strongest, heard };
    };
    const loud = drop(0.55, 7);
    expect(loud.strongest).toBeGreaterThan(3.0);
    expect(loud.heard, '1.75 m').toBe(true);
    expect(drop(0.55, 9).heard, '2.25 m').toBe(false);
    const quiet = drop(0.35, 7);
    expect(quiet.strongest).toBeGreaterThan(2.0);
    expect(quiet.strongest).toBeLessThan(3.0);
    expect(quiet.heard, '3.0 m/s보다 약한 충돌').toBe(false);
    const spring = start(R, withStarter('tv_on', rolling(-2, 2, 2)), layoutOf([{ kind: 'spring_pad', gx: -4, gz: 8, yMm: 0, rot: 0 }, { ...CAT, gx: -4, gz: 14 }]));
    const events = until(spring, (e) => e.some((x) => x.type === 'launch'));
    expect(meowed(events), '스프링 발사').toBe(true);
    spring.dispose();
  });

  test('움직이는 연쇄 물체에 밀리면 놀라고, 멈춘 물체 옆에서는 가만히 있다', async () => {
    const R = await rapier();
    const sim = start(R, withStarter('tv_on', rolling(-1.5, 2, 1.2)), layoutOf([{ ...CAT, gx: 0, gz: 8, rot: 6 }]));
    const events = until(sim, meowed);
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['activate', 'meow']));
    expect(sim.chain.map((c) => [c.key, c.cause])).toEqual([['starter', null], ['part:1', sim.entities.find((e) => e.role === 'starter')?.index]]);
    expect(heading(sim), '공이 민 쪽').toBe(0);
    sim.dispose();
    const calm = start(R, withStarter('tv_on', resting(-0.3695, 2)), layoutOf([{ ...CAT, gx: 0, gz: 8 }]));
    const [ball, cat] = [calm.entities.find((e) => e.role === 'starter') as SimEntity, catOf(calm)];
    let touching = 0;
    for (let i = 0; i < 120; i++) {
      expect(meowed(calm.step())).toBe(false);
      calm.world.contactPair(ball.bodies[0].body.collider(0), cat.bodies[0].body.collider(0), (m) => {
        touching += m.numContacts() > 0 ? 1 : 0;
      });
    }
    expect(touching, '맞닿은 틱').toBeGreaterThan(20);
    expect(cat.active).toBe(false);
    calm.dispose();
  });

  test('반대쪽에 가장 가까운 15° 방향을 보고 2.5 m/s로 90틱 달아난 뒤 멈춘다', async () => {
    const R = await rapier();
    for (const [gx, gz, dx, dz, rot] of [[-10, 12, -1, 0, 0], [-10, 14, 0, 1, 6], [6, 3, 1, -1, 15], [-10, 8, -1, -0.3, 23]]) {
      const sim = start(R, withStarter('tv_on', AWAY), layoutOf([{ ...CAT, gx, gz, rot: 9 }]));
      const [before, tick] = [at(sim), sim.tick];
      expect(makeNoise(sim, { position: vec(before.x + dx, 0.14, before.z + dz) }).map((e) => e.type)).toEqual(['activate', 'meow']);
      expect(heading(sim)).toBe(rot);
      const facing = rotateByQuat(vec(1, 0, 0), catOf(sim).bodies[0].body.rotation());
      expect(facing.x, `${rot} 보는 방향`).toBeCloseTo(Math.cos(rot * TURN), 5);
      expect(facing.z, `${rot} 보는 방향`).toBeCloseTo(-Math.sin(rot * TURN), 5);
      while (sim.isRunning(catOf(sim))) {
        sim.step();
        const v = speedOf(sim);
        expect(Math.sqrt(v.x * v.x + v.z * v.z), '달리는 속도').toBeGreaterThan(RUNNER.speed - 0.2);
      }
      expect(sim.tick - tick, '달리는 시간').toBe(91);
      const after = at(sim);
      const ran = Math.sqrt((after.x - before.x) ** 2 + (after.z - before.z) ** 2);
      expect(ran).toBeGreaterThan(3.4);
      expect((after.x - before.x) / ran, '달린 방향').toBeCloseTo(Math.cos(rot * TURN), 2);
      expect((after.z - before.z) / ran, '달린 방향').toBeCloseTo(-Math.sin(rot * TURN), 2);
      for (let i = 0; i < 120; i++) sim.step();
      expect(Math.abs(speedOf(sim).x) + Math.abs(speedOf(sim).z), '멈춤').toBeLessThan(0.05);
      sim.dispose();
    }
  });

  test('자리가 겹치면 보던 방향으로, 벽에 막히면 제자리, 떨어지는 동안에는 밀지 않는다', async () => {
    const R = await rapier();
    const same = start(R, withStarter('tv_on', AWAY), layoutOf([{ ...CAT, gx: 0, gz: 8, rot: 9 }]));
    makeNoise(same, { position: at(same) });
    expect(heading(same)).toBe(9);
    same.dispose();

    const wall = start(R, withStarter('tv_on', AWAY), layoutOf([{ ...CAT, gx: -19, gz: 12 }]));
    makeNoise(wall, { position: vec(-3, 0.14, 3), range: 9 });
    expect(heading(wall)).toBe(12);
    for (let i = 0; i < 30; i++) wall.step();
    const stuck = at(wall);
    expect(stuck.x).toBeCloseTo(ROOM.minX + 0.17, 1);
    for (let i = 0; i < 40; i++) wall.step();
    expect(Math.abs(at(wall).x - stuck.x) + Math.abs(at(wall).y - stuck.y) + Math.abs(at(wall).z - stuck.z)).toBeLessThan(0.02);
    wall.dispose();

    const falling = start(R, withStarter('tv_on', AWAY), layoutOf([{ ...CAT, gx: 0, gz: -2, yMm: 500 }]));
    const { body } = catOf(falling).bodies[0];
    body.setTranslation({ x: 0, y: 2.5, z: 2 }, true);
    body.setLinvel({ x: 0, y: -1.2, z: 0 }, true);
    makeNoise(falling, { position: vec(-1, 2.5, 2) });
    for (let i = 0; i < 20; i++) falling.step();
    expect(speedOf(falling).x, '떨어지는 중').toBeCloseTo(0, 5);
    until(falling, () => speedOf(falling).x > 2);
    expect(at(falling).y, '땅에 닿은 뒤에 달림').toBeLessThan(0.2);
    falling.dispose();
  });

  test('여러 소리가 나면 가장 가까운 것에서 달아나고, 자기 소리에는 놀라지 않는다', async () => {
    const R = await rapier();
    const sim = start(R, withStarter('tv_on', AWAY), layoutOf([{ ...CAT, gx: 0, gz: 8 }]));
    expect(makeNoise(sim, { position: vec(0.1, 0.14, 2), by: catOf(sim).index })).toEqual([]);
    makeNoise(sim, { position: vec(-1.5, 0.14, 2) }, { position: vec(0, 0.14, 3) }, { position: vec(2, 0.14, 2) });
    expect(heading(sim)).toBe(6);
    sim.dispose();
  });

  test('소리에는 30틱이 지나야 다시 놀라고, 사람의 개입에는 바로 놀란다', async () => {
    const R = await rapier();
    const sim = start(R, withStarter('tv_on', resting(-1, 2)), layoutOf([{ ...CAT, gx: 0, gz: 8 }]));
    makeNoise(sim, { position: vec(-1, 0.14, 2) });
    for (let i = 0; i < RUNNER.restTicks - 1; i++) sim.step();
    const ahead = () => vec(at(sim).x + 0.5, 0.14, at(sim).z);
    expect(meowed(makeNoise(sim, { position: ahead() })), '29틱').toBe(false);
    sim.step();
    expect(meowed(makeNoise(sim, { position: ahead() })), '30틱').toBe(true);
    expect(heading(sim)).toBe(12);
    sim.step();
    const cat = at(sim);
    expect(sim.nudge(0, 'clap', Math.round((cat.x - 1.2) * 1000), Math.round(cat.z * 1000), 0)).toBe('ok');
    expect(meowed(sim.step()), '놀란 지 1틱 뒤의 박수').toBe(true);
    expect(heading(sim)).toBe(0);
    sim.dispose();
  });

  test('입김·점프·박수는 모두 사람 반대쪽으로 달아나게 하고, 처음이면 가까운 연쇄 물체를 원인으로 1단계가 된다', async () => {
    const R = await rapier();
    for (const [kind, x, z] of [['puff', -1.2, 2], ['stomp', -0.3, 2.9], ['clap', -1, 1.2], ['clap', -2.6, 3.2]] as [NudgeKind, number, number][]) {
      const sim = start(R, withStarter('tv_on', resting(-1.6, 2.4)), layoutOf([{ ...CAT, gx: 0, gz: 8 }]));
      sim.step();
      const { tick } = sim;
      expect(sim.nudge(0, kind, x * 1000, z * 1000, 0), kind).toBe('ok');
      const events = sim.step();
      expect(events.map((e) => e.type).filter((t) => t !== 'impact'), kind).toEqual(['nudge', 'activate', 'meow']);
      expect(sim.stages).toBe(1);
      expect(sim.chain.at(-1), kind).toMatchObject({ key: 'part:1', cause: sim.entities.find((e) => e.role === 'starter')?.index, tick: tick + 1 });
      const away = Math.atan2(-(2 - z), 0 - x) / TURN;
      expect(heading(sim), kind).toBe((Math.round(away) + 24) % 24);
      for (let i = 0; i < 20; i++) sim.step();
      sim.dispose();
    }
  });

  test('이미 연쇄에 든 고양이가 사람에게 가장 가까운 연쇄 물체여도 입김·점프·박수에 놀란다', async () => {
    const R = await rapier();
    for (const kind of ['puff', 'stomp', 'clap'] as NudgeKind[]) {
      const sim = start(R, withStarter('tv_on', rolling(-1, 2, 1.2)), layoutOf([{ ...CAT, gx: 0, gz: 8 }]));
      until(sim, meowed);
      for (let i = 0; i < 60; i++) sim.step();
      const [cat, ball] = [at(sim), sim.entityPosition(sim.entities.find((e) => e.role === 'starter') as SimEntity)];
      const person = vec(cat.x + 0.8, 0, cat.z);
      expect(Math.abs(person.x - ball.x), '공보다 고양이가 가까움').toBeGreaterThan(0.9);
      expect(sim.nudge(0, kind, Math.round(person.x * 1000), Math.round(person.z * 1000), 12), kind).toBe('ok');
      expect(meowed(sim.step()), kind).toBe(true);
      expect(heading(sim), kind).toBe(12);
      sim.dispose();
    }
  });

  test('박수는 고양이에게만 통하고, 3.0 m 밖이거나 연쇄에서 멀면 쓰지 못한다', async () => {
    const R = await rapier();
    const layout = layoutOf([{ ...CAT, gx: 0, gz: 8 }, { kind: 'ping_pong_ball', gx: -8, gz: 8, yMm: 0, rot: 0 }]);
    const sim = start(R, withStarter('tv_on', resting(-2.6, 2)), layout);
    expect(sim.checkNudge(0, 'clap', -2990, 2000, 0)).toBe('ok');
    expect(sim.checkNudge(0, 'clap', -3010, 2000, 0), '3.0 m 밖').toBe('miss');
    expect(sim.checkNudge(0, 'clap', -1000, 2000, 0), '곁이 아님').toBe('far');
    expect(sim.nudge(0, 'clap', -2500, 2000, 0)).toBe('ok');
    sim.step();
    const ball = sim.entities.find((e) => e.partId === 2) as SimEntity;
    expect(Math.abs(ball.bodies[0].body.linvel().x), '탁구공은 그대로').toBeLessThan(0.01);
    sim.dispose();
  });

  test('울음소리는 할아버지를 깨우지 않고, 바닥의 고양이는 할아버지에게 닿지 못하고, TV 버튼은 누른다', async () => {
    const R = await rapier();
    const nap = start(R, withStarter('wake_grandpa', resting(-1, 1)), layoutOf([{ ...CAT, gx: 7, gz: 3 }]));
    const target = nap.entities.find((e) => e.key === 'grandpa') as SimEntity;
    const cat = at(nap);
    makeNoise(nap, { position: vec(cat.x - (target.origin.x - cat.x) * 0.2, 0.14, cat.z - (target.origin.z - cat.z) * 0.2) });
    for (let i = 0; i < 200; i++) nap.step();
    expect(nap.props.grandpa).toBe(false);
    nap.dispose();
    const tv = new RunSim(R, withStarter('tv_on', resting(-1.6, 1.5)), layoutOf([{ ...CAT, gx: -12, gz: 6 }]), { players: 1 });
    expect(tv.nudge(0, 'clap', -2000, 1500, 0)).toBe('ok');
    const outcome = tv.runToEnd();
    expect(outcome).toMatchObject({ success: true, reason: 'button', stages: 1 });
    tv.dispose();
  });

  test('별: 단계와 부품 수에는 세고, 장치 수에는 세지 않는다', async () => {
    const R = await rapier();
    const layout = layoutOf([{ ...CAT, gx: -12, gz: 6 }, { kind: 'squeaky_duck', gx: -9, gz: 6, yMm: 0, rot: 0 }]);
    const outcome = simulate(R, withStarter('tv_on', rolling(-1.2, 1.5, -2)), layout);
    expect(outcome.chain.map((c) => c.key).sort()).toEqual(['part:1', 'part:2', 'starter']);
    expect(outcome).toMatchObject({ success: true, stages: 2, partsUsed: 2, devicesUsed: 1 });
    expect(outcome.stars[2], '장치 2개 이상').toBe(false);
  });

  test('같은 배치와 기록은 같은 해시를 낸다', async () => {
    const R = await rapier();
    const g = goal('tv_on');
    const layout = layoutOf([{ ...CAT, gx: -4, gz: 10, rot: 3 }, { kind: 'squeaky_duck', gx: -8, gz: 11, yMm: 0, rot: 0 }]);
    const live = new RunSim(R, g, layout, { players: 2 });
    while (live.tick < 90) live.step();
    const spot = live.entityPosition(live.entities[live.chain[0].entity]);
    expect(live.nudge(1, 'clap', Math.round(spot.x * 1000), Math.round((spot.z + 0.8) * 1000), 0)).toBe('ok');
    const played = live.runToEnd();
    live.dispose();
    const replay = simulate(R, g, layout, { nudges: played.nudges });
    expect([replay.hash, replay.endTick, replay.stages]).toEqual([played.hash, played.endTick, played.stages]);
    expect(simulate(R, g, layout).hash).toBe(simulate(R, g, layout).hash);
    expect(simulate(R, g, layout).hash).not.toBe(played.hash);
  });
});
