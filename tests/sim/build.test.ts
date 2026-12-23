// 빌드 상태 테스트 (같은 프레임에 두 플레이어가 같은 곳에 놓으면 P1만 놓인다)
import { describe, expect, test } from 'vitest';
import { BuildState } from '../../src/game/build';
import type { Character } from '../../src/game/characters';
import type { PartKind } from '../../src/sim/data/parts';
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

  test('쌓을 수 있는 부품이어도 높이가 달라지면 P2는 거부된다', () => {
    const build = sameFrame(['book', 'book']);
    expect(build.layout.placements).toHaveLength(1);
    expect(build.layout.placements[0].yMm).toBe(0);
  });
});
