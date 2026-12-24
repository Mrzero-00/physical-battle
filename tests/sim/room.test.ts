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

describe('RD-8 가짜 방의 배치와 벽', () => {
  const g = tinyGoal('lamp', BALL);

  test('RD-8 방 밖·겹침·금지 구역·높이 초과가 거부된다', () => {
    const layout = emptyLayout();
    expect(checkPlacement('book', 13, 2, 0, goal('tv_on'), layout).ok, '거실에서는 방 안').toBe(true);
    expect(checkPlacement('book', 13, 2, 0, g, layout).problem).toBe('bounds');
    expect(checkPlacement('book', 0, 11, 0, g, layout).problem).toBe('bounds');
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

  test('RD-8 네 벽으로 던진 공이 벽까지 가고 방을 나가지 않는다', async () => {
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
      return { maxX: Math.max(...seen.map((p) => p.x)), minX: Math.min(...seen.map((p) => p.x)), maxZ: Math.max(...seen.map((p) => p.z)), minZ: Math.min(...seen.map((p) => p.z)) };
    };
    expect(reach(vec(0, 0.5, 0.4), vec(8, 0, 0)).maxX).toBeCloseTo(TINY_ROOM.maxX - 0.2, 1);
    expect(reach(vec(0, 0.5, -0.5), vec(-8, 0, 0)).minX).toBeCloseTo(TINY_ROOM.minX + 0.2, 1);
    expect(reach(vec(-1, 0.5, 0), vec(0, 0, 8)).maxZ).toBeCloseTo(TINY_ROOM.maxZ - 0.2, 1);
    expect(reach(vec(1, 0.5, 0), vec(0, 0, -8)).minZ).toBeCloseTo(TINY_ROOM.minZ + 0.2, 1);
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

describe('RD-9 가짜 방의 판정', () => {
  test.each(CASES)('RD-9 $reason 이유로 $target 목표를 이루고, 다시 돌려도 같다', async ({ reason, target, starter, layout = emptyLayout() }) => {
    const R = await rapier();
    const g = tinyGoal(target, starter);
    const { outcome, events } = run(R, g, layout);
    expect(outcome).toMatchObject({ success: true, reason });
    expect(events.find((e) => e.type === 'prop')).toMatchObject({ prop: target, reason });
    expect(run(R, g, layout).outcome.hash).toBe(outcome.hash);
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
