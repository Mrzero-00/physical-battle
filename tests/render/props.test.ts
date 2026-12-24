// AP-12 소품 상태 전환·AP-13 연출 입자 단위 테스트
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { CONFETTI_CAPACITY, DUST_CAPACITY, Effects } from '../../src/render/effects';
import { bodyGroup, partStyle } from '../../src/render/meshes';
import { buildPropNodes, showProps } from '../../src/render/room';
import { LIVING_ROOM } from '../../src/sim/data/livingRoom';
import { PARTS } from '../../src/sim/data/parts';

function named(root: THREE.Object3D, name: string): THREE.Object3D {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(name);
  return node;
}

describe('AP-12 소품 상태', () => {
  test('AP-12 할아버지·촛불·TV 노드가 상태에 따라 바뀐다', () => {
    const nodes = buildPropNodes(LIVING_ROOM);
    const group = new THREE.Group();
    group.add(nodes.grandpa.root, nodes.candle.root, nodes.tv.root);
    showProps(nodes, { grandpa: false, candle: false, tv_button: false });
    expect(named(group, 'eyesClosed').visible).toBe(true);
    expect(named(group, 'eyesOpen').visible).toBe(false);
    expect(named(group, 'flame').visible).toBe(true);
    expect(named(group, 'screenOn').visible).toBe(false);
    showProps(nodes, { grandpa: true, candle: true, tv_button: true });
    expect(named(group, 'eyesClosed').visible).toBe(false);
    expect(named(group, 'eyesOpen').visible).toBe(true);
    expect(named(group, 'flame').visible).toBe(false);
    expect(named(group, 'screenOn').visible).toBe(true);
  });

  test('AP-12 선풍기에 blades 노드가 있다', () => {
    const fan = PARTS.fan;
    expect(named(bodyGroup(fan.bodies[0], partStyle(fan.kind)), 'blades')).toBeTruthy();
  });
});

function instanced(root: THREE.Object3D): THREE.InstancedMesh[] {
  const found: THREE.InstancedMesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) found.push(o as THREE.InstancedMesh);
  });
  return found;
}

describe('AP-13 연출 입자', () => {
  test('AP-13 InstancedMesh 두 개, 상한 160·64, 넘치게 터뜨려도 상한 안', () => {
    const fx = new Effects(LIVING_ROOM);
    expect(instanced(fx.group)).toHaveLength(2);
    expect(CONFETTI_CAPACITY).toBeLessThanOrEqual(160);
    expect(DUST_CAPACITY).toBeLessThanOrEqual(64);
    for (let i = 0; i < 8; i++) fx.burst({ x: 0, y: 1, z: 0 });
    for (let i = 0; i < 40; i++) fx.puff({ x: 0, y: 0, z: 0 }, 1);
    expect(fx.active).toBeLessThanOrEqual(fx.capacity);
    expect(fx.active).toBeGreaterThan(0);
    for (let i = 0; i < 120; i++) fx.update(1 / 60);
    expect(fx.confetti.active).toBeGreaterThan(0);
    expect(fx.dust.active).toBe(0);
    fx.clear();
    expect(fx.active).toBe(0);
  });

  test('AP-13 색종이는 어느 목표에서든 절반 넘게 2.5초 이상 날리고 바닥에 남는다', () => {
    const { candle, grandpa } = LIVING_ROOM.props;
    const goals = [{ ...candle.base, y: candle.base.y + candle.halfHeight * 2 }, grandpa.head, { x: -4.1, y: 0.35, z: 1.5 }];
    for (const position of goals) {
      const fx = new Effects(LIVING_ROOM);
      fx.burst(position);
      const pieces = fx.active;
      expect(pieces).toBeGreaterThanOrEqual(80);
      expect(pieces).toBeLessThanOrEqual(150);
      for (let i = 0; i < 150; i++) fx.update(1 / 60);
      const flying = fx.confetti.particles.filter((p) => p.alive && !p.landed).length;
      expect(flying / pieces, JSON.stringify(position)).toBeGreaterThan(0.5);
      for (let i = 0; i < 1800; i++) fx.update(1 / 60);
      expect(fx.active / pieces, JSON.stringify(position)).toBeGreaterThan(0.7);
      expect(fx.confetti.particles.filter((p) => p.alive && !p.landed)).toHaveLength(0);
    }
  });

  test('AP-13 줄인 움직임이면 입자를 만들지 않는다', () => {
    const fx = new Effects(LIVING_ROOM);
    fx.enabled = false;
    fx.burst({ x: 0, y: 1, z: 0 });
    fx.puff({ x: 0, y: 0, z: 0 }, 1);
    expect(fx.active).toBe(0);
  });

  test('AP-13 src에 Math.random이 없다', () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
    expect(walk('src').filter((f) => readFileSync(f, 'utf8').includes('Math.random'))).toEqual([]);
  });
});
