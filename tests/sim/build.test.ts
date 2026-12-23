// 빌드 상태 테스트 (같은 프레임에 두 플레이어가 같은 곳에 놓으면 P1만 놓인다)
import { describe, expect, test } from 'vitest';
import { BuildState } from '../../src/game/build';
import type { Character } from '../../src/game/characters';
import type { PartKind } from '../../src/sim/data/parts';
import { addPlacement, validateLayout } from '../../src/sim/layout';
import { goal } from './helpers';

function sameFrame(kinds: [PartKind, PartKind]): BuildState {
  const build = new BuildState(goal('candle_out'), 2);
  build.players[0].kind = kinds[0];
  build.players[1].kind = kinds[1];
  const chars: Character[] = [
    { index: 0, x: 0, z: 2, fx: 1, fz: 0, walk: 0 },
    { index: 1, x: 2, z: 2, fx: -1, fz: 0, walk: 0 },
  ];
  build.updateGhost(0, chars[0]);
  build.updateGhost(1, chars[1]);
  expect(build.players[0].ghost?.state).toBe('place');
  expect(build.players[1].ghost?.state).toBe('place');
  expect([build.players[0].ghost?.gx, build.players[0].ghost?.gz]).toEqual([build.players[1].ghost?.gx, build.players[1].ghost?.gz]);
  expect(build.act(0)).toBe('place');
  expect(build.act(1)).toBe('reject');
  return build;
}

describe('같은 프레임 동시 놓기', () => {
  test('부품이 겹치면 P1만 놓이고 P2는 집지 않고 거부된다', () => {
    const build = sameFrame(['ping_pong_ball', 'domino_set']);
    expect(build.layout.placements.map((p) => p.kind)).toEqual(['ping_pong_ball']);
  });

  test('P1이 책 위에 쌓는 프레임에 P2가 아래 책을 집으려 하면 거부되어 공중에 뜨지 않는다', () => {
    const build = new BuildState(goal('candle_out'), 2);
    addPlacement(build.layout, 'book', 4, 8, 0, 0);
    addPlacement(build.layout, 'ping_pong_ball', -8, 8, 0, 0);
    build.players[0].kind = 'book';
    build.players[1].kind = 'ping_pong_ball';
    build.updateGhost(0, { index: 0, x: 0, z: 2, fx: 1, fz: 0, walk: 0 });
    build.updateGhost(1, { index: 1, x: 2, z: 2, fx: -1, fz: 0, walk: 0 });
    expect(build.players[0].ghost).toMatchObject({ state: 'place', yMm: 80 });
    expect(build.players[1].ghost).toMatchObject({ state: 'pick', yMm: 0 });
    expect(build.act(0)).toBe('place');
    expect(build.act(1)).toBe('reject');
    expect(build.layout.placements.filter((p) => p.kind === 'book').map((p) => p.yMm).sort()).toEqual([0, 80]);
    expect(validateLayout(goal('candle_out'), build.layout, 2).errors).toEqual([]);
  });

  test('쌓을 수 있는 부품이어도 높이가 달라지면 P2는 거부된다', () => {
    const build = sameFrame(['book', 'book']);
    expect(build.layout.placements).toHaveLength(1);
    expect(build.layout.placements[0].yMm).toBe(0);
  });
});
