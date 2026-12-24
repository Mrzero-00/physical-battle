// AP-7·AP-8 형태 테스트 (둥근 법선, 보이는 모양과 충돌 모양의 일치)
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { bodyGroup, fixtureGroup, fixtureStyle, partStyle, poseStyle } from '../../src/render/meshes';
import { buildCandle, buildGrandpa, furniturePieces, roomShellGeometry } from '../../src/render/room';
import { GOALS } from '../../src/sim/data/goals';
import { LIVING_ROOM as ROOM } from '../../src/sim/data/livingRoom';
import { PARTS, PART_ORDER, POSES, POSE_ORDER, type BodyDef } from '../../src/sim/data/parts';
import { FURNITURE_GROUPS } from '../../src/sim/data/room';
import { colliderBounds, distinctNormals, firstHitY, visibleBounds } from './helpers';

const { furniture: FURNITURE, props: PROPS } = ROOM;
const chute = GOALS.flatMap((g) => g.fixtures)[0];

interface Case {
  name: string;
  def: BodyDef;
  group: THREE.Group;
  sensors: Parameters<typeof colliderBounds>[1];
}

function cases(): Case[] {
  const list: Case[] = [];
  for (const kind of PART_ORDER) {
    const part = PARTS[kind];
    part.bodies.forEach((def, i) => list.push({ name: `${kind}/${def.role}`, def, group: bodyGroup(def, partStyle(kind)), sensors: part.sensors.filter((s) => s.body === i) }));
  }
  for (const pose of POSE_ORDER) POSES[pose].bodies.forEach((def) => list.push({ name: `${pose}/${def.role}`, def, group: bodyGroup(def, poseStyle(pose, 0)), sensors: [] }));
  return list;
}

function solidMesh(group: THREE.Group): THREE.Mesh {
  let found: THREE.Mesh | null = null;
  group.traverse((o) => {
    if (o.userData.solid) found = o as THREE.Mesh;
  });
  if (!found) throw new Error('solid mesh');
  return found;
}

function meshOf(geometry: THREE.BufferGeometry): THREE.Mesh {
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
}

describe('AP-7 둥근 형태', () => {
  test('AP-7 렌더 코드에 각진 BoxGeometry가 없다', () => {
    const hits = readdirSync('src/render').filter((f) => readFileSync(`src/render/${f}`, 'utf8').includes('new THREE.BoxGeometry('));
    expect(hits).toEqual([]);
  });

  test('AP-7 몸체·가구·미끄럼틀은 서로 다른 법선 방향이 20개 이상이다', () => {
    for (const c of cases()) expect(distinctNormals(solidMesh(c.group).geometry), c.name).toBeGreaterThanOrEqual(20);
    for (const f of furniturePieces(ROOM)) expect(distinctNormals(f.geometry), f.id).toBeGreaterThanOrEqual(20);
    expect(distinctNormals(solidMesh(fixtureGroup(chute.id, chute.shape)).geometry), 'chute').toBeGreaterThanOrEqual(20);
  });
});

describe('AP-8 보이는 모양 = 충돌 모양', () => {
  test('AP-8a 몸체 경계는 ±0.02, 장식 포함 초과 폭은 0.06 이하다', () => {
    for (const c of cases()) {
      const collider = colliderBounds(c.def);
      const solid = visibleBounds(solidMesh(c.group));
      const all = visibleBounds(c.group);
      const allowed = colliderBounds(c.def, c.sensors);
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(Math.abs(solid.min[axis] - collider.min[axis]), `${c.name} solid min ${axis}`).toBeLessThanOrEqual(0.02);
        expect(Math.abs(solid.max[axis] - collider.max[axis]), `${c.name} solid max ${axis}`).toBeLessThanOrEqual(0.02);
        expect(allowed.min[axis] - all.min[axis], `${c.name} decor min ${axis}`).toBeLessThanOrEqual(0.06);
        expect(all.max[axis] - allowed.max[axis], `${c.name} decor max ${axis}`).toBeLessThanOrEqual(0.06);
      }
    }
  });

  test('PO-11 배치기 몸은 앞뒤 어디를 재도 충돌 면과 0.03 m 안에서 같고, 공 몸의 장식은 한가운데에서 0.40 m 안이다', () => {
    const drawn = (name: string) => {
      const found = cases().find((c) => c.name === name);
      if (!found) throw new Error(name);
      found.group.updateMatrixWorld(true);
      const meshes: THREE.Mesh[] = [];
      found.group.traverseVisible((o) => {
        if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
      });
      return { bounds: colliderBounds(found.def), meshes };
    };
    const plate = drawn('bumper/body');
    for (const side of [-1, 1]) {
      const face = side > 0 ? plate.bounds.max.x : plate.bounds.min.x;
      for (const height of [0.1, 0.2, 0.34]) {
        for (const z of [-0.5, -0.3, 0, 0.3, 0.5]) {
          const hits = new THREE.Raycaster(new THREE.Vector3(side * 5, plate.bounds.min.y + height, z), new THREE.Vector3(-side, 0, 0)).intersectObjects(plate.meshes, false);
          expect(hits.length, `${side} ${height} ${z}`).toBeGreaterThan(0);
          expect(Math.abs(hits[0].point.x - face), `${side} ${height} ${z}`).toBeLessThanOrEqual(0.03);
        }
      }
    }
    const p = new THREE.Vector3();
    let farthest = 0;
    for (const mesh of drawn('curl/body').meshes) {
      const at = mesh.geometry.attributes.position;
      for (let i = 0; i < at.count; i++) farthest = Math.max(farthest, p.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld).length());
    }
    expect(farthest).toBeGreaterThan(0.33);
    expect(farthest).toBeLessThanOrEqual(0.4);
  });

  test('AP-8b 경사로·경사 몸·미끄럼틀 윗면이 충돌 경사면과 ±0.03 안에서 같다', () => {
    const wedges: [string, THREE.Group, number, number, number][] = [];
    for (const c of cases()) {
      const s = c.def.shapes[0];
      if (s.type === 'wedge') wedges.push([c.name, c.group, s.halfLength, s.halfWidth, s.height]);
    }
    if (chute.shape.type !== 'wedge') throw new Error('chute');
    wedges.push(['chute', fixtureGroup(chute.id, chute.shape), chute.shape.halfLength, chute.shape.halfWidth, chute.shape.height]);
    expect(wedges).toHaveLength(3);
    for (const [name, group, L, W, H] of wedges) {
      for (const t of [0.25, 0.5, 0.75]) {
        const x = -L + 2 * L * t;
        for (const z of [-(W - 0.01), 0, W - 0.01]) {
          const y = firstHitY(group, x, z);
          expect(y, `${name} ${t} ${z}`).not.toBeNull();
          expect(Math.abs((y as number) - (H * (L - x)) / (2 * L)), `${name} ${t} ${z}`).toBeLessThanOrEqual(0.03);
        }
      }
    }
  });

  test('AP-8c 쌓을 수 있는 가구 윗면은 충돌 윗면의 −0.02~+0.01이다', () => {
    const pieces = furniturePieces(ROOM);
    for (const f of FURNITURE.filter((x) => x.surface)) {
      const piece = pieces.find((p) => p.id === f.id);
      if (!piece) throw new Error(f.id);
      const mesh = meshOf(piece.geometry);
      const w = f.box.max.x - f.box.min.x;
      const d = f.box.max.z - f.box.min.z;
      const cx = (f.box.min.x + f.box.max.x) / 2;
      const cz = (f.box.min.z + f.box.max.z) / 2;
      const points = [[cx, cz], [cx - w / 4, cz - d / 4], [cx + w / 4, cz - d / 4], [cx - w / 4, cz + d / 4], [cx + w / 4, cz + d / 4]];
      for (const [x, z] of points) {
        const y = firstHitY(mesh, x, z);
        expect(y, `${f.id} ${x},${z}`).not.toBeNull();
        const diff = (y as number) - f.box.max.y;
        expect(diff, `${f.id} ${x},${z}`).toBeGreaterThanOrEqual(-0.02);
        expect(diff, `${f.id} ${x},${z}`).toBeLessThanOrEqual(0.01);
      }
    }
  });

  test('AP-8d 가구 그룹 옆면은 y 0.15에서 막혀 있고 충돌 면과 ±0.06 안이다', () => {
    const pieces = furniturePieces(ROOM);
    for (const { group } of FURNITURE_GROUPS) {
      const boxes = FURNITURE.filter((f) => f.group === group).map((f) => f.box);
      const root = new THREE.Group();
      for (const p of pieces.filter((x) => x.group === group)) root.add(meshOf(p.geometry));
      root.updateMatrixWorld(true);
      const bounds = new THREE.Box3();
      for (const b of boxes) bounds.union(new THREE.Box3(new THREE.Vector3(b.min.x, b.min.y, b.min.z), new THREE.Vector3(b.max.x, b.max.y, b.max.z)));
      const center = bounds.getCenter(new THREE.Vector3());
      const y = 0.15;
      for (const dir of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)]) {
        const origin = new THREE.Vector3(center.x, y, center.z).addScaledVector(dir, -20);
        const hits = new THREE.Raycaster(origin, dir).intersectObjects(root.children, false);
        expect(hits.length, `${group} ${dir.toArray()}`).toBeGreaterThan(0);
        let collider = Infinity;
        for (const b of boxes) {
          if (b.min.y > y || b.max.y < y) continue;
          const box = new THREE.Box3(new THREE.Vector3(b.min.x, b.min.y, b.min.z), new THREE.Vector3(b.max.x, b.max.y, b.max.z));
          const p = new THREE.Ray(origin, dir).intersectBox(box, new THREE.Vector3());
          if (p) collider = Math.min(collider, p.distanceTo(origin));
        }
        expect(Math.abs(hits[0].distance - collider), `${group} ${dir.toArray()}`).toBeLessThanOrEqual(0.06);
      }
    }
  });

  test('AP-8e 할아버지와 촛불은 충돌 경계 +0.2 안에 있다', () => {
    const g = PROPS.grandpa;
    const gBounds = new THREE.Box3(
      new THREE.Vector3(g.center.x - g.radius, g.center.y - g.halfHeight - g.radius, g.center.z - g.radius),
      new THREE.Vector3(g.center.x + g.radius, g.center.y + g.halfHeight + g.radius, g.center.z + g.radius),
    ).expandByScalar(0.2);
    const c = PROPS.candle;
    const cBounds = new THREE.Box3(
      new THREE.Vector3(c.base.x - c.radius, c.base.y, c.base.z - c.radius),
      new THREE.Vector3(c.base.x + c.radius, c.base.y + c.halfHeight * 2, c.base.z + c.radius),
    ).expandByScalar(0.2);
    const grandpa = visibleBounds(buildGrandpa(PROPS.grandpa).root);
    const candle = visibleBounds(buildCandle(PROPS.candle).root);
    expect(gBounds.containsBox(grandpa), JSON.stringify(grandpa)).toBe(true);
    expect(cBounds.containsBox(candle), JSON.stringify(candle)).toBe(true);
  });

  test('AP-8f 방 메시 경계는 방 꼭짓점 경계 +0.05 안이다', () => {
    const b = visibleBounds(meshOf(roomShellGeometry(ROOM)));
    const m = 0.05;
    expect(b.min.x).toBeGreaterThanOrEqual(ROOM.minX - 0.15 - m);
    expect(b.max.x).toBeLessThanOrEqual(ROOM.maxX + m);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.2 - m);
    expect(b.max.y).toBeLessThanOrEqual(ROOM.wallHeight + m);
    expect(b.min.z).toBeGreaterThanOrEqual(ROOM.minZ - 0.15 - m);
    expect(b.max.z).toBeLessThanOrEqual(ROOM.maxZ + m);
  });
});

test('fixtureStyle은 데이터에 없는 id도 기본 색을 쓴다', () => {
  expect(fixtureStyle('unknown').tone.main).toMatch(/^#/);
});
