// AP-9 캐릭터·포즈 구성과 기분별 움직임 테스트
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { CharacterRig, characterGroup, type Mood } from '../../src/render/character';
import { bodyGroup, poseStyle } from '../../src/render/meshes';
import { FACE_COLORS, PLAYER_COLORS } from '../../src/render/palette';
import { POSES, POSE_ORDER } from '../../src/sim/data/parts';
import { visibleBounds } from './helpers';

const FACE_NODES = ['eyeL', 'eyeR', 'pupilL', 'pupilR', 'cheekL', 'cheekR'];
const NODES = ['body', ...FACE_NODES, 'armL', 'armR', 'legL', 'legR'];

function find(root: THREE.Object3D, name: string): THREE.Object3D {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`missing ${name}`);
  return node;
}

function radius(mesh: THREE.Object3D): number {
  const g = (mesh as THREE.Mesh).geometry;
  g.computeBoundingSphere();
  return (g.boundingSphere as THREE.Sphere).radius * mesh.scale.y;
}

function colorOf(mesh: THREE.Object3D): string {
  return `#${((mesh as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString()}`;
}

function run(rig: CharacterRig, mood: Mood, seconds: number, reduced = false): { squash: number[]; lift: number[] } {
  const squash: number[] = [];
  const lift: number[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    rig.update({ mood, dt: 1 / 60, moveYaw: 1, cameraYaw: -0.9, interacted: false, focus: null, reduced });
    squash.push(rig.squash);
    lift.push(rig.lift);
  }
  return { squash, lift };
}

describe('AP-9 캐릭터와 포즈', () => {
  test('AP-9 캐릭터 노드 11개, 크기, 눈, 색', () => {
    PLAYER_COLORS.forEach((color) => {
      const root = characterGroup(color);
      for (const name of NODES) expect(find(root, name), name).toBeTruthy();
      const all = visibleBounds(root, (o) => o.name === 'ring');
      const height = all.max.y - all.min.y;
      expect(height).toBeGreaterThanOrEqual(0.95);
      expect(height).toBeLessThanOrEqual(1.15);
      const body = visibleBounds(find(root, 'body'));
      expect(body.max.x - body.min.x).toBeLessThanOrEqual(0.6);
      expect(body.max.z - body.min.z).toBeLessThanOrEqual(0.6);
      expect(all.max.x - all.min.x).toBeLessThanOrEqual(0.75);
      expect(all.max.z - all.min.z).toBeLessThanOrEqual(0.75);
      for (const side of ['L', 'R']) {
        const eye = radius(find(root, `eye${side}`));
        const pupil = radius(find(root, `pupil${side}`));
        expect(eye).toBeGreaterThanOrEqual(0.07);
        expect(pupil / eye).toBeGreaterThanOrEqual(0.4);
        expect(pupil / eye).toBeLessThanOrEqual(0.6);
        expect(colorOf(find(root, `cheek${side}`))).toBe(FACE_COLORS.cheek);
      }
      expect(colorOf(find(root, 'body'))).toBe(color);
    });
  });

  test('AP-9 기둥·경사 포즈에 얼굴 노드 6개가 있다', () => {
    for (const pose of POSE_ORDER) {
      const group = bodyGroup(POSES[pose].bodies[0], poseStyle(pose, 1));
      for (const name of FACE_NODES) expect(find(group, name), `${pose} ${name}`).toBeTruthy();
    }
  });

  test('걷기는 튀고 눌리며, 환호는 높이 뛰고, 실망은 낮아진다', () => {
    const walk = run(new CharacterRig(PLAYER_COLORS[0], 1), 'walk', 1);
    expect(Math.max(...walk.squash) - Math.min(...walk.squash)).toBeGreaterThanOrEqual(0.06);
    expect(Math.max(...walk.lift)).toBeGreaterThanOrEqual(0.04);
    const cheer = run(new CharacterRig(PLAYER_COLORS[1], 2), 'cheer', 1);
    expect(Math.max(...cheer.lift)).toBeGreaterThanOrEqual(0.15);
    const slump = run(new CharacterRig(PLAYER_COLORS[0], 3), 'slump', 0.5);
    expect(slump.squash[slump.squash.length - 1]).toBeLessThanOrEqual(0.92);
  });

  test('AP-10 가만히 있다가 한 번 누르면 이동 방향으로 끝까지 돌고, 잠시 뒤 다시 카메라를 본다', () => {
    const rig = new CharacterRig(PLAYER_COLORS[0], 6);
    const step = (seconds: number, interacted = false) => {
      for (let t = 0; t < seconds - 1e-6; t += 1 / 60) rig.update({ mood: 'idle', dt: 1 / 60, moveYaw: 1.6, cameraYaw: -0.9, interacted, focus: null, reduced: false });
    };
    const toward = (yaw: number) => {
      const dir = rig.direction();
      return dir.x * Math.cos(yaw) - dir.z * Math.sin(yaw);
    };
    step(2);
    expect(toward(-0.9)).toBeGreaterThan(0.95);
    step(1 / 60, true);
    step(0.3);
    expect(toward(1.6), '누른 뒤 0.3초').toBeGreaterThanOrEqual(0.9);
    step(0.4);
    expect(toward(1.6), '0.8초까지 유지').toBeGreaterThanOrEqual(0.9);
    step(0.6);
    expect(toward(-0.9), '다시 카메라').toBeGreaterThanOrEqual(0.7);
  });

  test('줄인 움직임이면 멈춰 있고, 가만히 있으면 카메라를 보며 깜빡인다', () => {
    const reduced = new CharacterRig(PLAYER_COLORS[0], 4);
    const still = run(reduced, 'walk', 1, true);
    expect(new Set(still.squash)).toEqual(new Set([1]));
    expect(new Set(still.lift)).toEqual(new Set([0]));
    expect(reduced.blinks).toBe(0);
    for (const mood of ['idle', 'watch', 'cheer', 'slump'] as Mood[]) {
      run(reduced, mood, 0.1, true);
      const arms = () => ['armL', 'armR'].map((n) => find(reduced.root, n).rotation.toArray().slice(0, 3));
      const before = arms();
      run(reduced, mood, 0.4, true);
      expect(arms(), `줄인 움직임 ${mood}`).toEqual(before);
    }
    const idle = new CharacterRig(PLAYER_COLORS[1], 5);
    run(idle, 'idle', 8);
    expect(idle.blinks).toBeGreaterThanOrEqual(1);
    const dir = idle.direction();
    expect(dir.x * Math.cos(-0.9) + dir.z * -Math.sin(-0.9)).toBeGreaterThan(0.95);
  });
});
