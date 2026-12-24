// PO-8 굳은 몸의 조작 규칙 테스트 (자세 바꾸기, 비켜 앉기, 돌기, 풀기, 다시 굳기, 무작위 누름)
import { describe, expect, test } from 'vitest';
import { BuildState } from '../../src/game/build';
import { faceRot, facingRot, moveCharacter, obstaclesFor, spawnCharacter, type Character } from '../../src/game/characters';
import { GOALS } from '../../src/sim/data/goals';
import { POSE_ORDER, type PartKind, type PoseKind } from '../../src/sim/data/parts';
import { validateLayout, type Layout } from '../../src/sim/layout';

const [goal] = GOALS;
const standing = (x: number, z: number, rot = 0, index = 0): Character => {
  const c = { ...spawnCharacter(index, goal.room), x, z };
  faceRot(c, rot);
  return c;
};
const OPEN = standing(0, 2);

function frozenAt(c: Character, players = 1): BuildState {
  const build = new BuildState(goal, players);
  expect(build.freeze(c.index, c)).toBe('freeze');
  return build;
}

function crowd(build: BuildState, parts: [PartKind, number, number, number][]): void {
  parts.forEach(([kind, gx, gz, rot], i) => build.layout.placements.push({ id: 100 + i, kind, gx, gz, yMm: 0, rot }));
  expect(validateLayout(goal, build.layout, build.players.length)).toEqual({ ok: true, errors: [] });
}

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('PO-8 자세 바꾸기', () => {
  test('처음은 기둥이고, 바꿀 때마다 경사·배치기·공·기둥이 되며 자리와 각도는 그대로다', () => {
    const build = frozenAt(standing(0, 2, 5));
    const seen = [build.body(0)];
    for (let i = 0; i < 4; i++) {
      expect(build.cycle(0)).toBe('freeze');
      seen.push(build.body(0));
    }
    expect(seen).toEqual((['pillar', 'slope', 'bumper', 'curl', 'pillar'] as PoseKind[]).map((pose) => ({ player: 0, pose, gx: 0, gz: 8, yMm: 0, rot: 5 })));
  });

  test('0.5 m 안에도 자리가 없는 자세는 건너뛰고, 다른 자세가 하나도 안 들어가면 거절하고 그대로 둔다', () => {
    const lane = frozenAt(OPEN);
    crowd(lane, [['plank', 2, 8, 6], ['plank', -2, 8, 6]]);
    expect(lane.otherPose(0), '경사는 0.9 m 골목에 안 들어감').toBe('bumper');
    expect([1, 2, 3].map(() => [lane.cycle(0), lane.players[0].pose])).toEqual([['freeze', 'bumper'], ['freeze', 'curl'], ['freeze', 'pillar']]);
    const boxed = frozenAt(standing(0, 2, 6));
    crowd(boxed, [['plank', 1, 8, 6], ['plank', -1, 8, 6]]);
    const before = boxed.snapshot();
    expect([boxed.otherPose(0), boxed.cycle(0), boxed.rotate(0, 1), boxed.rotate(0, -1)]).toEqual([null, 'reject', 'reject', 'reject']);
    expect(boxed.layout).toEqual(before);
  });
});

describe('PO-8 비켜 앉기', () => {
  const cell = (build: BuildState, i = 0) => [build.body(i)?.gx, build.body(i)?.gz];

  test('앞이 막힌 자세만 한 칸 물러나고, 자리가 나는 자세는 굳은 칸으로 돌아온다', () => {
    const build = frozenAt(OPEN);
    crowd(build, [['plank', 2, 8, 6]]);
    const seen = [1, 2, 3, 4].map(() => {
      build.cycle(0);
      return [build.players[0].pose, ...cell(build)];
    });
    expect(seen).toEqual([['slope', -1, 8], ['bumper', 0, 8], ['curl', 0, 8], ['pillar', 0, 8]]);
  });

  test('돌다가 걸리면 물러나고, 되돌리면 굳은 칸으로 돌아온다', () => {
    const build = frozenAt(OPEN);
    crowd(build, [['plank', 2, 8, 6]]);
    build.cycle(0);
    build.cycle(0);
    const turn = (dir: number) => [1, 2, 3, 4, 5, 6].map(() => {
      expect(build.rotate(0, dir)).toBe('rotate');
      return cell(build);
    });
    expect(turn(1)).toEqual([[0, 8], [0, 8], [-1, 8], [-1, 8], [-1, 8], [-1, 8]]);
    expect(turn(-1)).toEqual([[-1, 8], [-1, 8], [-1, 8], [0, 8], [0, 8], [0, 8]]);
  });

  test('같은 거리면 보는 쪽의 뒤로 비킨다', () => {
    for (const [rot, gx, gz] of [[0, -2, 8], [6, 0, 10], [12, 2, 8], [18, 0, 6]]) {
      const build = new BuildState(goal, 1);
      crowd(build, [['book', 0, 8, 0]]);
      build.freeze(0, standing(0, 2, rot));
      expect(build.body(0), `${rot * 15}°`).toEqual({ player: 0, pose: 'pillar', gx, gz, yMm: 0, rot });
    }
  });

  test('남의 몸은 비키고, 내 몸 때문에 비키지는 않는다', () => {
    const build = frozenAt(OPEN, 2);
    const second = standing(0, 2, 0, 1);
    expect([build.canFreeze(1, second), build.freeze(1, second), cell(build, 1)]).toEqual([true, 'freeze', [-2, 8]]);
    build.freeze(0, OPEN);
    for (const pose of ['slope', 'bumper', 'curl', 'pillar']) {
      build.cycle(1);
      expect([build.players[1].pose, cell(build, 1)]).toEqual([pose, [0, 8]]);
    }
  });

  test('기둥이 설 칸이 없어도 들어가는 자세가 있으면 그 자세로 굳는다', () => {
    const build = new BuildState(goal, 1);
    crowd(build, [['plank', -2, 6, 6], ['plank', 1, 7, 6]]);
    expect([build.canFreeze(0, OPEN), build.freeze(0, OPEN), build.players[0].pose, cell(build)]).toEqual([true, 'freeze', 'bumper', [0, 8]]);
  });

  test('0.5 m 안에 굳을 칸이 없으면 거절하고, 걸어 나오면 굳는다', () => {
    const build = new BuildState(goal, 1);
    crowd(build, [['ramp', 0, 8, 0]]);
    const inside = standing(0, 2, 3);
    expect([build.canFreeze(0, inside), build.freeze(0, inside), build.layout.bodies]).toEqual([false, 'reject', []]);
    const out = standing(0, 2.25, 3);
    expect([build.canFreeze(0, out), build.freeze(0, out), cell(build)]).toEqual([true, 'freeze', [0, 11]]);
  });
});

describe('PO-8 돌기와 풀기', () => {
  test('양쪽으로 15°씩 돈다', () => {
    const build = frozenAt(standing(0, 2, 23));
    expect([build.rotate(0, 1), build.body(0)?.rot, build.rotate(0, 1), build.body(0)?.rot]).toEqual(['rotate', 0, 'rotate', 1]);
    expect([build.rotate(0, -1), build.rotate(0, -1), build.body(0)?.rot]).toEqual(['rotate', 'rotate', 23]);
  });

  test('어느 자세에서든 한 번에 풀리고, 다시 굳으면 마지막 자세와 돌려 둔 각도다', () => {
    for (const pose of POSE_ORDER) {
      const c = standing(0, 2, 3);
      const build = frozenAt(c);
      while (build.players[0].pose !== pose) build.cycle(0);
      build.rotate(0, 1);
      build.rotate(0, 1);
      faceRot(c, build.body(0)!.rot);
      expect([build.freeze(0, c), build.players[0].pose, build.layout.bodies], pose).toEqual(['unfreeze', null, []]);
      expect([build.freeze(0, c), build.body(0)], pose).toEqual(['freeze', { player: 0, pose, gx: 0, gz: 8, yMm: 0, rot: 5 }]);
    }
  });

  test('마지막 자세가 안 들어가면 다음 것으로 굳고, 새 목표는 기둥부터, 되돌리면 그 배치의 자세다', () => {
    const c = standing(0, 2);
    const build = frozenAt(c);
    build.cycle(0);
    build.cycle(0);
    expect(build.players[0].pose).toBe('bumper');
    const kept = build.snapshot();
    build.freeze(0, c);
    crowd(build, [['plank', 0, 10, 0], ['plank', 0, 6, 0]]);
    expect([build.freeze(0, c), build.players[0].pose], '배치기는 0.9 m 골목에 가로로 안 들어감').toEqual(['freeze', 'curl']);
    expect(frozenAt(c).players[0].pose).toBe('pillar');
    const again = new BuildState(goal, 1);
    again.restore(kept);
    expect([again.players[0].pose, again.body(0)]).toEqual(['bumper', kept.bodies[0]]);
    again.freeze(0, c);
    again.freeze(0, c);
    expect(again.players[0].pose).toBe('bumper');
    const resumed = new BuildState(goal, 1);
    resumed.restore(kept);
    expect([resumed.cycle(0), resumed.rotate(0, 1), resumed.body(0)], '되돌린 자리에서 이어 감').toEqual(['freeze', 'rotate', { ...kept.bodies[0], pose: 'curl', rot: 1 }]);
  });

  test('보는 쪽은 24방향 모두 그대로 되돌아온다', () => {
    for (let rot = 0; rot < 24; rot++) expect(facingRot(standing(0, 0, rot))).toBe(rot);
  });
});

test('PO-8 굳은 동안 고른 부품과 그 각도는 그대로다', () => {
  const build = new BuildState(goal, 1);
  build.cycle(0);
  build.rotate(0, 1);
  const { kind, rot } = build.players[0];
  build.freeze(0, OPEN);
  for (let i = 0; i < 3; i++) build.cycle(0);
  build.rotate(0, 1);
  expect([build.act(0), build.players[0].kind, build.players[0].rot]).toEqual(['reject', kind, rot]);
  build.freeze(0, OPEN);
  expect([build.players[0].kind, build.players[0].rot]).toEqual([kind, rot]);
});

test('PO-8 네 명이 시작 자리에서 모두 배치기 몸이 될 수 있다', () => {
  const build = new BuildState(goal, 4);
  const seats = [0, 1, 2, 3].map((i) => spawnCharacter(i, goal.room));
  for (const c of seats) {
    build.freeze(c.index, c);
    while (build.players[c.index].pose !== 'bumper') expect(build.cycle(c.index)).toBe('freeze');
  }
  expect(build.layout.bodies.map((b) => b.pose)).toEqual(['bumper', 'bumper', 'bumper', 'bumper']);
  expect(validateLayout(goal, build.layout, 4)).toEqual({ ok: true, errors: [] });
});

test('PO-8 아무렇게나 1,000번 눌러도 배치가 규칙에 맞고, 거절이면 아무것도 바뀌지 않는다', () => {
  const r = random(20261224);
  const build = new BuildState(goal, 4);
  const seats = [0, 1, 2, 3].map((i) => spawnCharacter(i, goal.room));
  const obstacles = obstaclesFor(goal);
  const seen = new Map<string, number>();
  const poses = new Set<PoseKind>();
  let shifted = 0;
  for (let n = 0; n < 1000; n++) {
    const c = seats[Math.floor(r() * 4)];
    const { index } = c;
    const frozen = build.players[index].pose !== null;
    if (!frozen) {
      const [moveX, moveY] = [r() * 2 - 1, r() * 2 - 1];
      for (let k = 0; k < 20; k++) moveCharacter(c, { moveX, moveY } as Parameters<typeof moveCharacter>[1], 1 / 60, obstacles, goal.room);
    }
    build.updateGhost(index, c);
    const before: Layout = build.snapshot();
    const press = (['place', 'cycle', 'left', 'right', 'freeze'] as const)[Math.floor(r() * 5)];
    const got = press === 'place' ? build.act(index) : press === 'cycle' ? build.cycle(index) : press === 'freeze' ? build.freeze(index, c) : build.rotate(index, press === 'left' ? -1 : 1);
    const what = `${n}번째 ${press} → ${got}`;
    expect(validateLayout(goal, build.layout, 4), what).toEqual({ ok: true, errors: [] });
    if (got === 'reject') expect(build.layout, what).toEqual(before);
    expect(build.players[index].pose, what).toBe(build.body(index)?.pose ?? null);
    if (frozen) expect(got === 'reject' ? press !== 'freeze' : press !== 'place', what).toBe(true);
    const { pose, home } = build.players[index];
    const body = build.body(index);
    if (pose) poses.add(pose);
    if (body) {
      const far = (body.gx - home.gx) ** 2 + (body.gz - home.gz) ** 2;
      expect(far, `${what} 굳은 칸에서`).toBeLessThanOrEqual(4);
      if (far > 0) shifted += 1;
      Object.assign(c, { x: body.gx / 4, z: body.gz / 4 });
    }
    const key = `${frozen ? '굳은 채' : '걷다가'} ${press} ${got}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  expect([...poses].sort()).toEqual([...POSE_ORDER].sort());
  expect(shifted, '비켜 앉은 적').toBeGreaterThan(20);
  expect(seen.size, JSON.stringify([...seen])).toBeGreaterThan(10);
});
