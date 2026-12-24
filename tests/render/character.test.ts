// AP-9·PO-12 캐릭터·포즈 구성, 기분별 움직임, 굳은 몸의 표정·배·이름표 자리 테스트
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { CharacterRig, FrozenBody, characterGroup, type Mood } from '../../src/render/character';
import { bodyGroup, poseStyle } from '../../src/render/meshes';
import { FACE_COLORS, PLAYER_COLORS } from '../../src/render/palette';
import { LAUNCH, POSES, POSE_ORDER, type PoseKind } from '../../src/sim/data/parts';
import { visibleBounds } from './helpers';

const FACE_NODES = ['eyeL', 'eyeR', 'pupilL', 'pupilR', 'cheekL', 'cheekR'];
const MOUTH_NODES = ['mouthLine', 'mouthRound', 'mouthOpen', 'mouthSad', 'mouthSmile'];
const AHEAD = { y: 0, z: 0 };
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

function frozen(pose: PoseKind): FrozenBody {
  const [def] = POSES[pose].bodies;
  return new FrozenBody(bodyGroup(def, poseStyle(pose, 0)), def);
}

function mouthOf(body: FrozenBody, mood: Mood = 'watch', reduced = false): string[] {
  body.update(mood, AHEAD, reduced);
  return MOUTH_NODES.filter((name) => find(body.root, name).visible);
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

  test('AP-9·PO-12 네 포즈에 얼굴 노드 6개가 있고, 눈이 기둥보다 작지 않다', () => {
    const eyes = POSE_ORDER.map((pose) => {
      const { root } = frozen(pose);
      for (const name of FACE_NODES) expect(find(root, name), `${pose} ${name}`).toBeTruthy();
      return radius(find(root, 'eyeL'));
    });
    expect(POSE_ORDER[0]).toBe('pillar');
    for (const eye of eyes) expect(eye).toBeGreaterThanOrEqual(eyes[0]);
  });

  test('HD-2 굳은 사람은 넘어지기 시작하면 입이 동그래지고, 결과 화면에서는 환호하거나 실망한다', () => {
    const mouth = (mood: Mood, degrees: number) => {
      const body = frozen('pillar');
      body.root.rotation.set(0, 1, (degrees * Math.PI) / 180);
      return mouthOf(body, mood);
    };
    expect([0, 9, -11, 90].map((degrees) => mouth('watch', degrees))).toEqual([['mouthLine'], ['mouthLine'], ['mouthRound'], ['mouthRound']]);
    expect([mouth('cheer', 90), mouth('slump', 90)]).toEqual([['mouthOpen'], ['mouthSad']]);
  });

  test('PO-12 공 몸은 기울기가 아니라 옮겨 간 거리로 입이 동그래지고, 이름표 자리는 어떻게 굴러도 같다', () => {
    const ball = frozen('curl');
    ball.root.position.set(2, 0.34, -1);
    const body = new FrozenBody(ball.root, POSES.curl.bodies[0]);
    const tags = new Set<string>();
    const mouths = [0, 0.05, 0.07, 1.5].map((moved) => {
      body.root.position.setX(2 + moved);
      const seen = new Set<string>();
      for (let turn = 0; turn < 24; turn++) {
        body.root.rotation.set(turn * 1.7, turn * 0.9, turn * 0.6);
        for (const name of mouthOf(body)) seen.add(name);
        const at = body.helmetCenter();
        if (at) tags.add([at.x - moved, at.y, at.z].map((v) => v.toFixed(4)).join());
      }
      return [...seen];
    });
    expect(mouths).toEqual([['mouthLine'], ['mouthLine'], ['mouthRound'], ['mouthRound']]);
    expect([...tags]).toEqual(['2.0000,0.5000,-1.0000']);
    expect([mouthOf(body, 'cheer'), mouthOf(body, 'slump')]).toEqual([['mouthOpen'], ['mouthSad']]);
  });

  test('PO-12 배치기 몸은 쳐 내는 0.3초만 입이 동그랗고 배를 내밀며, 경사는 언제나 일자 입이다', () => {
    const bumper = frozen('bumper');
    const belly = find(bumper.root, 'belly');
    mouthOf(bumper);
    const rest = belly.scale.clone();
    const push = (ticks: number, mood: Mood = 'watch', reduced = false) => {
      bumper.sincePush = ticks;
      const [mouth] = mouthOf(bumper, mood, reduced);
      return { mouth, out: belly.scale.x - rest.x };
    };
    for (let round = 0; round < 3; round++) {
      const seen = Array.from({ length: 30 }, (_, ticks) => push(ticks));
      expect(LAUNCH.pushTicks).toBe(18);
      expect(seen.map(({ mouth }) => mouth)).toEqual(seen.map((_, ticks) => (ticks < 18 ? 'mouthRound' : 'mouthLine')));
      expect(seen[0].out, '닿기 전에 쳐 내므로 바로 나와 있음').toBeCloseTo(0.25, 5);
      for (let ticks = 1; ticks < 30; ticks++) expect(seen[ticks].out, `${ticks}틱`).toBeLessThanOrEqual(seen[ticks - 1].out);
      expect(seen[17].out).toBeLessThan(0.02);
      expect(seen[18].out).toBe(0);
      expect(belly.scale.toArray()).toEqual(rest.toArray());
    }
    bumper.root.position.set(1, 0.55, 2);
    bumper.root.rotation.set(0, -Math.PI / 2, 0);
    let started = 0;
    const lean = (x: number) => {
      started += LAUNCH.pushTicks;
      expect(push(17).mouth, '앞의 배치기가 막 끝나는 참').toBe('mouthRound');
      bumper.push({ x: 1 + x, y: 0.2, z: 2.6 }, started);
      push(0);
      bumper.push({ x: 1, y: 0.2, z: 2.6 }, started);
      push(1);
      const first = belly.position.z;
      push(12);
      const later = belly.position.z;
      push(18);
      return [first, later / first, belly.position.z];
    };
    for (const [x, side] of [[-0.1, 0.1], [0.7, -0.22], [-0.7, 0.22]]) {
      const [first, later, end] = lean(x);
      expect(first, `물건이 들어온 쪽으로 쏠려 나옴 ${x}`).toBeCloseTo(side, 5);
      expect(later).toBeLessThan(0.5);
      expect(end).toBeCloseTo(0, 9);
    }
    expect(push(2, 'watch', true), '줄인 움직임이면 입만').toEqual({ mouth: 'mouthRound', out: 0 });
    expect([push(2, 'cheer'), push(2, 'slump')]).toEqual([{ mouth: 'mouthOpen', out: 0 }, { mouth: 'mouthSad', out: 0 }]);
    const slope = frozen('slope');
    slope.sincePush = 1000;
    expect(mouthOf(slope)).toEqual(['mouthLine']);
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

  test('GD-8 글자 판의 높이는 걸음에는 그대로고 크게 뛸 때만 따라가며, 클립에서는 언제나 선 키다', () => {
    const standing = new CharacterRig(PLAYER_COLORS[0], 1).headHeight();
    for (const [mood, headMoves, tagMoves] of [['walk', 0.18, false], ['stomp', 0.4, true], ['cheer', 0.3, true], ['slump', 0, false]] as const) {
      const rig = new CharacterRig(PLAYER_COLORS[0], 1);
      const heights = Array.from({ length: 60 }, () => {
        run(rig, mood, 1 / 60);
        return [rig.headHeight(), rig.tagHeight(false), rig.tagHeight(true)];
      });
      const [head, live, clip] = [0, 1, 2].map((k) => heights.map((h) => h[k]));
      expect(Math.max(...head) - Math.min(...head), mood).toBeGreaterThanOrEqual(headMoves);
      expect([Math.min(...live), Math.max(...live) > standing + 0.1], mood).toEqual([standing, tagMoves]);
      if (!tagMoves) expect(new Set(live), mood).toEqual(new Set([standing]));
      expect(Math.max(...live.map((v, i) => head[i] - v)), `${mood} 머리가 판의 아래 끝(머리에서 0.18 m 위)에 닿지 않음`).toBeLessThan(0.13);
      expect(new Set(clip), mood).toEqual(new Set([standing]));
    }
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

  test('개입 동작: 입김은 뒤로 부풀렸다 앞으로 숙이고, 점프는 눌렸다 뛰고, 박수는 손을 두 번 모은다', () => {
    const seconds = 0.5;
    const puff = new CharacterRig(PLAYER_COLORS[0], 7);
    const torso = find(puff.root, 'torso');
    const lean: number[] = [];
    const mouths = new Set<string>();
    const fat: number[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      run(puff, 'puff', 1 / 60);
      lean.push(torso.rotation.z);
      fat.push(puff.squash);
      for (const name of ['mouthLine', 'mouthRound', 'mouthSmile']) if (find(puff.root, name).visible) mouths.add(name);
    }
    expect(Math.max(...fat), '부풀림').toBeGreaterThanOrEqual(1.1);
    expect(Math.max(...lean), '뒤로 젖힘').toBeGreaterThanOrEqual(0.15);
    expect(Math.min(...lean), '앞으로 숙임').toBeLessThanOrEqual(-0.3);
    expect(lean.indexOf(Math.max(...lean))).toBeLessThan(lean.indexOf(Math.min(...lean)));
    expect(mouths).toEqual(new Set(['mouthLine', 'mouthRound']));

    const stomp = run(new CharacterRig(PLAYER_COLORS[1], 8), 'stomp', seconds);
    expect(stomp.squash[0], '먼저 구름').toBeLessThanOrEqual(0.78);
    expect(stomp.lift[0]).toBe(0);
    expect(Math.max(...stomp.lift), '뜀').toBeGreaterThanOrEqual(0.18);

    const clap = new CharacterRig(PLAYER_COLORS[2], 9);
    const gaps: number[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      run(clap, 'clap', 1 / 60);
      gaps.push(Math.abs(find(clap.root, 'armL').rotation.y));
    }
    const closed = gaps.filter((v, i) => v > 0.5 && v >= (gaps[i - 1] ?? 0) && v > (gaps[i + 1] ?? 0));
    expect(closed, '손을 모은 횟수').toHaveLength(2);
    const dir = clap.direction();
    expect(dir.x * Math.cos(-0.9) - dir.z * Math.sin(-0.9), '박수는 카메라를 봄').toBeGreaterThan(0.95);
  });

  test('줄인 움직임이면 개입 동작은 멈춘 자세이고, 세 자세의 팔이 서로 다르다', () => {
    const rig = new CharacterRig(PLAYER_COLORS[0], 11);
    const arms = () => ['armL', 'armR'].map((n) => find(rig.root, n).rotation.toArray().slice(0, 3));
    const poses = (['idle', 'puff', 'stomp', 'clap'] as Mood[]).map((mood) => {
      run(rig, mood, 0.1, true);
      const before = arms();
      const after = run(rig, mood, 0.4, true);
      expect(arms(), mood).toEqual(before);
      expect([new Set(after.lift), new Set(after.squash)], mood).toEqual([new Set([0]), new Set([1])]);
      return JSON.stringify(before);
    });
    expect(new Set(poses).size).toBe(4);
  });

  test('발밑 화살표는 조준이 있을 때만 나오고, 몸이 어디를 보든 조준 방향을 가리킨다', () => {
    const rig = new CharacterRig(PLAYER_COLORS[0], 10);
    const ring = find(rig.root, 'ring') as THREE.Mesh;
    const reach = () => {
      ring.geometry.computeBoundingBox();
      return (ring.geometry.boundingBox as THREE.Box3).max.x;
    };
    run(rig, 'walk', 0.2);
    expect(reach(), '조준 없음').toBeCloseTo(0.36, 2);
    for (const aim of [0, 1.3, -2.4]) {
      rig.update({ mood: 'watch', dt: 1 / 60, moveYaw: 1, cameraYaw: -0.9, interacted: false, aim, focus: null, reduced: false });
      expect(reach(), '조준 있음').toBeGreaterThan(0.7);
      rig.root.updateMatrixWorld(true);
      const tip = ring.localToWorld(new THREE.Vector3(1, 0, 0)).sub(ring.getWorldPosition(new THREE.Vector3()));
      expect(tip.x).toBeCloseTo(Math.cos(aim), 5);
      expect(tip.z).toBeCloseTo(-Math.sin(aim), 5);
    }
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
