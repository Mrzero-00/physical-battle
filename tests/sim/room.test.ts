// 방 데이터 테스트 (방의 규칙, 가짜 방의 배치·벽·판정)
import { describe, expect, test } from 'vitest';
import { MAX_PLAYERS } from '../../src/game/party';
import { spectatorRect } from '../../src/game/spectators';
import { GOALS, type StarterDef } from '../../src/sim/data/goals';
import type { Box3, PropDef } from '../../src/sim/data/room';
import { addPlacement, checkPlacement, emptyLayout, rectsOverlap, type Layout, type Rect } from '../../src/sim/layout';
import { vec, type Vec3 } from '../../src/sim/math';
import { RunSim, type JudgeReason } from '../../src/sim/run';
import { BELL_ROOM, TINY_ROOM, tinyGoal } from '../helpers/tiny-room';
import { goal, layoutOf, rapier, run } from './helpers';

const BALL: StarterDef = { kind: 'bowling_ball', position: vec(-1, 0, 1), rot: 0, velocity: null };
const ROOM_GOALS = [...GOALS, tinyGoal('lamp', BALL), tinyGoal('bell', BALL, BELL_ROOM)];
const rectOf = ({ min, max }: Box3): Rect => ({ minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z });

function ball(position: Vec3, velocity: Vec3): StarterDef {
  return { ...BALL, position, velocity };
}

describe('RD-7 방 데이터 규칙', () => {
  test.each(ROOM_GOALS.map((g) => [`${g.id} ${g.target}`, g] as const))('RD-7 %s의 방', (_, { room, target }) => {
    const props: PropDef[] = Object.values(room.props);
    expect(Object.keys(room.props), '목표물이 방에 있음').toContain(target);
    expect([room.minX + room.maxX, room.minZ + room.maxZ], '바닥 한가운데가 원점').toEqual([0, 0]);
    expect(room.maxX - room.minX).toBeLessThanOrEqual(10);
    expect(room.maxZ - room.minZ).toBeLessThanOrEqual(8);
    expect(new Set(props.map((p) => p.look)).size, '같은 모양의 소품은 하나').toBe(props.length);
    expect(props.filter((p) => p.kind === 'sleeper').length).toBeLessThanOrEqual(1);
    if (props.some((p) => p.look === 'tv')) expect(room.furniture.filter((f) => f.look === 'tv')).toHaveLength(1);
    for (const p of props.flatMap(({ mark, view }) => [mark, ...view])) {
      expect(p.x >= room.minX && p.x <= room.maxX && p.y >= 0 && p.y <= room.wallHeight && p.z >= room.minZ && p.z <= room.maxZ, JSON.stringify(p)).toBe(true);
    }
    const solids = [...room.furniture.map((f) => f.box), ...room.keepOut].map(rectOf);
    for (const spots of [room.spawns, room.titleSpots, room.spectatorHomes]) {
      const rects = spots.map(spectatorRect);
      expect(rects).toHaveLength(MAX_PLAYERS);
      rects.forEach((r, i) => {
        expect(r.minX >= room.minX && r.maxX <= room.maxX && r.minZ >= room.minZ && r.maxZ <= room.maxZ, `${i + 1}번 자리가 방 안`).toBe(true);
        for (const other of [...solids, ...rects.slice(i + 1)]) expect(rectsOverlap(r, other), `${i + 1}번 자리 ${JSON.stringify(other)}`).toBe(false);
      });
    }
  });

  test('RD-7 고정 소품은 id가 같으면 모양도 같다', () => {
    const shapes = new Map<string, string>();
    for (const { id, shape } of ROOM_GOALS.flatMap((g) => g.fixtures)) {
      expect(shapes.get(id) ?? JSON.stringify(shape), id).toBe(JSON.stringify(shape));
      shapes.set(id, JSON.stringify(shape));
    }
  });
});

const g = tinyGoal('lamp', BALL);

describe('RD-8 가짜 방의 배치와 벽', () => {

  test('RD-8 방 밖·겹침·금지 구역·높이 초과가 거부된다', () => {
    const layout = emptyLayout();
    expect(checkPlacement('book', 13, 2, 0, goal('tv_on'), layout).ok, '거실에서는 방 안').toBe(true);
    for (const [name, gx, gz, dx, dz] of [['오른쪽', 11, 2, 1, 0], ['왼쪽', -11, -4, -1, 0], ['앞', 0, 9, 0, 1], ['뒤', 3, -9, 0, -1]] as const) {
      expect(checkPlacement('book', gx, gz, 0, g, layout), `${name} 끝 안쪽`).toMatchObject({ ok: true, y: 0 });
      expect(checkPlacement('book', gx + dx, gz + dz, 0, g, layout).problem, `${name} 끝 바깥`).toBe('bounds');
    }
    expect(checkPlacement('book', -2, -8, 0, g, layout).problem, '등불 자리').toBe('blocked');
    expect(checkPlacement('book', 11, 6, 0, g, layout), '1.3 m 선반 위').toMatchObject({ y: 1.3, problem: 'height' });
    expect(checkPlacement('fan', -5, -8, 0, g, layout), '작업대 위의 1 m 선풍기').toMatchObject({ y: 0.6, problem: 'height' });
    addPlacement(layout, 'ramp', 0, 6, 0, 0);
    expect(checkPlacement('domino_set', 0, 6, 0, g, layout).problem).toBe('part');
  });

  test('RD-8 부품은 가짜 방의 탁자 위에 놓이고, 거실의 커피 테이블이 있던 자리에서는 바닥에 놓인다', () => {
    expect(checkPlacement('book', 5, 4, 0, g, emptyLayout())).toMatchObject({ ok: true, y: 0.45 });
    expect(checkPlacement('book', 0, -1, 0, goal('tv_on'), emptyLayout())).toMatchObject({ ok: true, y: 0.5 });
    expect(checkPlacement('book', 0, -1, 0, g, emptyLayout())).toMatchObject({ ok: true, y: 0 });
  });

  test('RD-8 네 벽과 천장으로 던진 공이 거기까지 가고 방을 나가지 않는다', async () => {
    const R = await rapier();
    const reach = (from: Vec3, velocity: Vec3) => {
      const sim = new RunSim(R, tinyGoal('lamp', ball(from, velocity)), emptyLayout());
      const body = sim.entities.find((e) => e.key === 'starter')?.bodies[0].body;
      const seen: Vec3[] = [];
      while (!sim.finished) {
        sim.step();
        if (body) seen.push({ ...body.translation() });
      }
      sim.dispose();
      return { maxY: Math.max(...seen.map((p) => p.y)), maxX: Math.max(...seen.map((p) => p.x)), minX: Math.min(...seen.map((p) => p.x)), maxZ: Math.max(...seen.map((p) => p.z)), minZ: Math.min(...seen.map((p) => p.z)) };
    };
    expect(reach(vec(0, 0.5, 0.4), vec(8, 0, 0)).maxX).toBeCloseTo(TINY_ROOM.maxX - 0.2, 1);
    expect(reach(vec(0, 0.5, -0.5), vec(-8, 0, 0)).minX).toBeCloseTo(TINY_ROOM.minX + 0.2, 1);
    expect(reach(vec(-1, 0.5, 0), vec(0, 0, 8)).maxZ).toBeCloseTo(TINY_ROOM.maxZ - 0.2, 1);
    expect(reach(vec(1, 0.5, 0), vec(0, 0, -8)).minZ).toBeCloseTo(TINY_ROOM.minZ + 0.2, 1);
    expect(reach(vec(0, 0.5, 0.4), vec(0, 12, 0)).maxY).toBeCloseTo(TINY_ROOM.ceiling - 0.2, 1);
  });
});

const CASES: { reason: JudgeReason; target: string; starter: StarterDef; layout?: Layout }[] = [
  { reason: 'button', target: 'bell', starter: ball(vec(-1, 0, 1), vec(-3, 0, 0)) },
  { reason: 'impact', target: 'guard', starter: ball(vec(1, 1.25, 0.25), vec(0, 0, 0)) },
  { reason: 'touch', target: 'guard', starter: { kind: 'ping_pong_ball', position: vec(2.25, 2, -0.5), rot: 0, velocity: vec(0, 0, 0) } },
  { reason: 'squeak', target: 'guard', starter: ball(vec(-0.5, 0, 0.25), vec(2, 0, 0)), layout: layoutOf([{ kind: 'squeaky_duck', gx: 2, gz: 1, yMm: 0, rot: 0 }]) },
  { reason: 'wind', target: 'lamp', starter: ball(vec(-0.5, 0, 1.25), vec(0, 0, -2.5)), layout: layoutOf([{ kind: 'fan', gx: -2, gz: 0, yMm: 0, rot: 6 }]) },
  { reason: 'flame', target: 'lamp', starter: ball(vec(-0.5, 1.5, -2.1), vec(0, 0, 0)) },
  { reason: 'tilt', target: 'lamp', starter: ball(vec(-0.125, 0.7, -2.1), vec(-3, 0, 0)) },
];

const { guard, lamp } = TINY_ROOM.props;
const SPOTS: Record<string, Vec3> = { bell: vec(-2.35, 0.225, 1.1), guard: guard.head, lamp: vec(lamp.base.x, lamp.base.y + lamp.halfHeight * 2 + 0.08, lamp.base.z) };

describe('RD-9 가짜 방의 판정', () => {
  test.each(CASES)('RD-9 $reason 이유로 $target 목표를 이루고, 다시 돌려도 같다', async ({ reason, target, starter, layout = emptyLayout() }) => {
    const R = await rapier();
    const tiny = tinyGoal(target, starter);
    const { outcome, events } = run(R, tiny, layout);
    expect(outcome).toMatchObject({ success: true, reason });
    expect(events.find((e) => e.type === 'prop')).toMatchObject({ prop: target, reason });
    const goal = events.find((e) => e.type === 'goal');
    const away = goal ? Math.hypot(goal.position.x - SPOTS[target].x, goal.position.y - SPOTS[target].y, goal.position.z - SPOTS[target].z) : Infinity;
    if (reason === 'tilt') expect(away, '넘어진 불꽃을 따라감').toBeGreaterThan(0.1);
    else expect(away, '축하할 자리').toBeLessThan(0.02);
    expect(run(R, tiny, layout).outcome.hash).toBe(outcome.hash);
  });

  test('RD-9 소품은 방에 적힌 순서와 크기로 만든다', async () => {
    const sim = new RunSim(await rapier(), g, emptyLayout());
    expect(sim.entities.filter((e) => e.role === 'prop').map((e) => e.key)).toEqual(Object.keys(TINY_ROOM.props));
    const sizes: number[][] = [];
    sim.world.forEachCollider((c) => {
      const { x, y, z } = c.parent()?.translation() ?? { x: 0, y: 0, z: 0 };
      if (!c.isSensor() && [guard.center, vec(lamp.base.x, lamp.base.y + lamp.halfHeight, lamp.base.z)].some((p) => Math.hypot(x - p.x, y - p.y, z - p.z) < 0.001)) sizes.push([c.radius(), c.halfHeight()]);
    });
    sim.dispose();
    [guard.radius, guard.halfHeight, lamp.radius, lamp.halfHeight].forEach((value, i) => expect(sizes.flat()[i]).toBeCloseTo(value, 5));
    expect(sizes).toHaveLength(2);
  });

  test('RD-9 한 틱에 이유가 겹치면 불꽃이 기울기보다, 건드림이 쿵보다 먼저다', async () => {
    const R = await rapier();
    expect(run(R, tinyGoal('guard', ball(vec(guard.head.x, 2.6, guard.head.z), vec(0, 0, 0))), emptyLayout()).outcome.reason).toBe('touch');
    const sim = new RunSim(R, tinyGoal('lamp', ball(vec(lamp.base.x + 0.255, lamp.base.y, lamp.base.z), vec(0, 0, 0))), emptyLayout());
    const [starter, candle] = ['starter', 'lamp'].map((key) => sim.entities.find((e) => e.key === key)?.bodies[0].body);
    sim.step();
    expect(sim.reason, '초에 닿기만 함').toBeNull();
    candle?.setRotation({ x: 0, y: 0, z: 0.5, w: Math.sqrt(0.75) }, true);
    const { x = 0, y = 0, z = 0 } = candle?.translation() ?? {};
    starter?.setTranslation({ x: x - 0.225, y: y + 0.13, z }, true);
    sim.step();
    expect(sim.reason).toBe('flame');
    sim.dispose();
  });

  test('RD-9 소품이 단추 하나뿐인 방에서는 선풍기와 오리가 작동해도 끝까지 가고 단추로 성공한다', async () => {
    const layout = layoutOf([
      { kind: 'squeaky_duck', gx: -2, gz: 4, yMm: 0, rot: 0 },
      { kind: 'fan', gx: -6, gz: 2, yMm: 0, rot: 6 },
    ]);
    const { outcome, events } = run(await rapier(), tinyGoal('bell', ball(vec(0.25, 0, 1), vec(-4, 0, 0)), BELL_ROOM), layout);
    expect(events.filter((e) => e.type === 'squeak').length).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'device' && e.behavior === 'blower')).toBe(true);
    expect(outcome).toMatchObject({ success: true, reason: 'button' });
  });
});
