// PT-7 서는 자리 테스트 (시작 화면 자리와 빌드 시작 위치가 겹치지 않고, 네 명이 동시에 놓을 수 있음)
import { describe, expect, test } from 'vitest';
import { BuildState } from '../../src/game/build';
import { spawnCharacter } from '../../src/game/characters';
import { MAX_PLAYERS } from '../../src/game/party';
import { spectatorRect } from '../../src/game/spectators';
import { PLAYER_COLORS } from '../../src/render/palette';
import { GOALS } from '../../src/sim/data/goals';
import { LIVING_ROOM as ROOM } from '../../src/sim/data/livingRoom';
import { collectSolids, emptyLayout, rectsOverlap } from '../../src/sim/layout';
import type { Vec3 } from '../../src/sim/math';

const { spawns: SPAWNS, titleSpots: TITLE_SPOTS, spectatorHomes: SPECTATOR_HOMES } = ROOM;
const players = Array.from({ length: MAX_PLAYERS }, (_, i) => i);

function expectClear(name: string, spots: Vec3[]): void {
  const rects = spots.map(spectatorRect);
  rects.forEach((r, i) => {
    expect(r.minX >= ROOM.minX && r.maxX <= ROOM.maxX && r.minZ >= ROOM.minZ && r.maxZ <= ROOM.maxZ, `${name} P${i + 1} 방 안`).toBe(true);
    for (const goal of GOALS) for (const s of collectSolids(goal, emptyLayout())) expect(rectsOverlap(r, s.rect), `${name} P${i + 1} ${goal.id} ${s.source}`).toBe(false);
    rects.slice(i + 1).forEach((other, j) => expect(rectsOverlap(r, other), `${name} P${i + 1}-P${i + j + 2}`).toBe(false));
  });
}

describe('PT-7 서는 자리', () => {
  test('PT-7 자리와 색이 네 명분이고, P1·P2의 자리는 M1과 같다', () => {
    for (const list of [SPAWNS, TITLE_SPOTS, SPECTATOR_HOMES, PLAYER_COLORS]) expect(list).toHaveLength(MAX_PLAYERS);
    expect(SPAWNS.slice(0, 2)).toEqual([{ x: -1.5, y: 0, z: 1.75 }, { x: 1.5, y: 0, z: 1.75 }]);
    expect(SPECTATOR_HOMES.slice(0, 2)).toEqual([{ x: -2.9, y: 0, z: 3.6 }, { x: -1.9, y: 0, z: 3.6 }]);
  });

  test('PT-7 시작 화면 자리와 빌드 시작 위치는 가구·고정 소품·시작 물체·서로와 겹치지 않는다', () => {
    expectClear('시작 화면', TITLE_SPOTS);
    expectClear('빌드', SPAWNS);
  });

  test('PT-7 세 목표 모두 네 명이 시작 위치에서 같은 프레임에 놓으면 부품 4개가 놓인다', () => {
    for (const goal of GOALS) {
      const build = new BuildState(goal, MAX_PLAYERS);
      const characters = players.map((i) => spawnCharacter(i, goal.room));
      for (const i of players) build.updateGhost(i, characters[i]);
      expect(players.map((i) => build.act(i)), goal.id).toEqual(['place', 'place', 'place', 'place']);
      expect(build.layout.placements, goal.id).toHaveLength(MAX_PLAYERS);
    }
  });
});
