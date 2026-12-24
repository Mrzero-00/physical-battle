// 가짜 방 테스트 (걷기·구경 자리·색종이·소품이 그 방을 쓰는지, 방을 치울 때 함께 쓰는 것은 남기는지)
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { moveCharacter, obstaclesFor, spawnCharacter } from '../../src/game/characters';
import { spectatorRect, spectatorSpots } from '../../src/game/spectators';
import { Effects } from '../../src/render/effects';
import { disposeOwned } from '../../src/render/meshes';
import { buildRoom } from '../../src/render/room';
import { GOALS, type StarterDef } from '../../src/sim/data/goals';
import { LIVING_ROOM } from '../../src/sim/data/livingRoom';
import type { RoomDef } from '../../src/sim/data/room';
import { addPlacement, collectSolids, emptyLayout, rectsOverlap } from '../../src/sim/layout';
import { vec } from '../../src/sim/math';
import { TINY_ROOM, tinyGoal } from '../helpers/tiny-room';
import { visibleBounds } from './helpers';

const STARTER: StarterDef = { kind: 'bowling_ball', position: vec(1.25, 0.45, 1), rot: 0, velocity: null };
const goal = tinyGoal('lamp', STARTER);
const SKIN = 0.28;

function walk(from: [number, number], dx: number, dz: number): { x: number; z: number } {
  const c = { ...spawnCharacter(0, goal.room), x: from[0], z: from[1] };
  const intent = { moveX: (dx - dz) * Math.SQRT1_2, moveY: -(dx + dz) * Math.SQRT1_2 };
  for (let i = 0; i < 180; i++) moveCharacter(c, intent as Parameters<typeof moveCharacter>[1], 1 / 60, obstaclesFor(goal), goal.room);
  return { x: c.x, z: c.z };
}

describe('RD-8 가짜 방에서 걷기·구경 자리·색종이', () => {
  test('RD-8 걷는 사람은 가짜 방의 네 벽과 가구에서 멈춘다', () => {
    expect(spawnCharacter(1, goal.room)).toMatchObject({ x: -0.25, z: 0.25 });
    expect(walk([0, 0.375], 1, 0).x).toBeCloseTo(TINY_ROOM.maxX - SKIN, 3);
    expect(walk([0, -0.5], -1, 0).x).toBeCloseTo(TINY_ROOM.minX + SKIN, 3);
    expect(walk([-1, 0], 0, 1).z).toBeCloseTo(TINY_ROOM.maxZ - SKIN, 3);
    expect(walk([1, 0], 0, -1).z).toBeCloseTo(TINY_ROOM.minZ + SKIN, 3);
    expect(walk([-0.5, 0], 0, -1).z, '작업대 앞').toBeCloseTo(-1.75 + SKIN, 3);
  });

  test('RD-8 구경 자리는 부품이 막아도 가짜 방 안에서 겹치지 않는다', () => {
    const layout = emptyLayout();
    expect(spectatorSpots(goal, layout)).toEqual(TINY_ROOM.spectatorHomes);
    for (const gx of [-8, 0]) addPlacement(layout, 'plank', gx, 8, 0, 0);
    const rects = spectatorSpots(goal, layout).map(spectatorRect);
    rects.forEach((r, i) => {
      expect(r.minX >= TINY_ROOM.minX && r.maxX <= TINY_ROOM.maxX && r.minZ >= TINY_ROOM.minZ && r.maxZ <= TINY_ROOM.maxZ, `${i + 1}번`).toBe(true);
      for (const other of [...collectSolids(goal, layout).map((s) => s.rect), ...rects.slice(i + 1)]) expect(rectsOverlap(r, other), `${i + 1}번`).toBe(false);
    });
  });

  test('RD-8 색종이는 가짜 방의 바닥이나 가구 위에만 앉는다', () => {
    const fx = new Effects(TINY_ROOM);
    const tops = (x: number, z: number) => [0, ...TINY_ROOM.furniture.filter(({ box: { min, max } }) => x >= min.x && x <= max.x && z >= min.z && z <= max.z).map((f) => f.box.max.y)];
    let landed = 0;
    let onTop = 0;
    for (const { view } of Object.values(TINY_ROOM.props)) {
      fx.clear();
      fx.burst(view[0]);
      for (let i = 0; i < 1800; i++) fx.update(1 / 60);
      for (const p of fx.confetti.particles.filter((q) => q.landed && q.alive)) {
        landed += 1;
        if (p.y > 0.3) onTop += 1;
        expect(p.x > TINY_ROOM.minX && p.x <= TINY_ROOM.maxX && p.z > TINY_ROOM.minZ && p.z <= TINY_ROOM.maxZ, `${p.x} ${p.z}`).toBe(true);
        expect(Math.min(...tops(p.x, p.z).map((y) => Math.abs(p.y - y))), `${p.x} ${p.y} ${p.z}`).toBeLessThan(0.03);
      }
    }
    expect(landed).toBeGreaterThan(150);
    expect(onTop, '가구 위에 앉은 것').toBeGreaterThan(20);
  });
});

function drawn(room: RoomDef) {
  const { root, nodes } = buildRoom(room);
  root.updateMatrixWorld(true);
  return { nodes, middle: (name: string) => visibleBounds(root.getObjectByName(name) as THREE.Object3D).getCenter(new THREE.Vector3()) };
}

describe('RD-10 가짜 방의 소품', () => {
  test('RD-10 소품은 가짜 방에 적힌 자리에, 적힌 쪽을 보고, 거실과 같은 높이로 그려진다', () => {
    const { bell, guard, lamp } = TINY_ROOM.props;
    const { grandpa, candle } = LIVING_ROOM.props;
    const [tiny, living] = [drawn(TINY_ROOM), drawn(LIVING_ROOM)];
    const eyes = tiny.middle('eyesClosed');
    expect(eyes.y - guard.head.y, '머리에서 본 눈높이').toBeCloseTo(living.middle('eyesClosed').y - grandpa.head.y, 3);
    expect(Math.abs(eyes.z - guard.head.z)).toBeLessThan(0.15);
    expect(guard.head.x - eyes.x, '-x 쪽을 봄').toBeGreaterThan(0.15);
    const flame = tiny.middle('flame');
    expect(Math.hypot(flame.x - lamp.base.x, flame.z - lamp.base.z)).toBeLessThan(0.01);
    expect(flame.y - lamp.base.y - lamp.halfHeight * 2, '초 끝에서 본 불꽃 높이').toBeCloseTo(living.middle('flame').y - candle.base.y - candle.halfHeight * 2, 3);
    expect(visibleBounds(tiny.nodes.tv.root).containsPoint(new THREE.Vector3(bell.button.max.x, 0.2, 1.1)), '단추').toBe(true);
    expect(tiny.middle('screenOff').x, '화면 가구의 앞면').toBeCloseTo(-2.794, 3);
  });
});

function owned(root: THREE.Object3D): Set<THREE.BufferGeometry | THREE.Material> {
  const found = new Set<THREE.BufferGeometry | THREE.Material>();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) for (const item of [o.geometry, o.material].flat()) found.add(item);
  });
  return found;
}

describe('RD-11 방을 치울 때', () => {
  test.each([['거실', GOALS[0].room], ['가짜 방', TINY_ROOM]] as [string, RoomDef][])('RD-11 %s에서 새로 만든 것만 해제하고 함께 쓰는 것은 남긴다', (_, room) => {
    const root = buildRoom(room).root;
    const [mine, other] = [owned(root), owned(buildRoom(room).root)];
    const gone = new Set<unknown>();
    for (const item of mine) item.addEventListener('dispose', () => gone.add(item));
    disposeOwned(root);
    expect([...mine].filter((item) => other.has(item)).length, '함께 쓰는 것').toBeGreaterThan(0);
    expect(gone.size, '새로 만든 것').toBeGreaterThan(5);
    expect([...mine].filter((item) => gone.has(item) === other.has(item))).toEqual([]);
  });
});
