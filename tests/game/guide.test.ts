// GD-2·GD-4·GD-6·GD-7 첫 판 안내 규칙 테스트 (순서, 경계 값, 굳은 사람, 떨어진 부품, 끊김, 첫 작동, 기기 고르기)
import { describe, expect, test } from 'vitest';
import { BuildState } from '../../src/game/build';
import { spawnCharacter } from '../../src/game/characters';
import { Guide, type GuideScene, type GuideStep, type Seat } from '../../src/game/guide';
import type { Phase } from '../../src/game/Game';
import { lastUsed } from '../../src/game/party';
import { DEVICE_ORDER, type DeviceId } from '../../src/input/devices';
import { GOALS } from '../../src/sim/data/goals';
import type { PartKind } from '../../src/sim/data/parts';
import { addPlacement, PROBLEM_LABELS } from '../../src/sim/layout';
import type { NudgeResult } from '../../src/sim/nudge';

const SEAT: Seat = { device: 'kb-left', releasePresses: 0, partsLeft: 2, badSpot: false, noRoom: false, moving: true, nudge: null };
const SCENE: GuideScene = { phase: 'build', goalIndex: 0, kindsLeft: 8, pieces: 0, secondsLeft: 150, lastChance: false, seats: [SEAT] };
const STEPS: GuideStep[] = ['walk', 'place', 'cycle', 'rotate', 'freeze'];
const PHASES: Phase[] = ['title', 'goal', 'build', 'repair', 'action', 'result', 'replay', 'clip', 'summary'];
const FRAME = 1 / 60;

function solo(seat: Partial<Seat> = {}, scene: Partial<GuideScene> = {}): GuideScene {
  return { ...SCENE, ...scene, seats: [{ ...SEAT, ...seat }] };
}

function look(guide: Guide, scene: GuideScene = SCENE, dt = FRAME) {
  return guide.update(dt, scene)[0];
}

function step(guide: Guide, scene: GuideScene = SCENE, dt = FRAME): GuideStep | null {
  return look(guide, scene, dt)?.step ?? null;
}

function after(...done: GuideStep[]): Guide {
  const guide = new Guide(1);
  for (const d of done) guide.did(0, d);
  return guide;
}

function orders<T>(items: T[]): T[][] {
  return items.length < 2 ? [items] : items.flatMap((x, i) => orders(items.filter((_, k) => k !== i)).map((rest) => [x, ...rest]));
}

describe('GD-2 빌드 안내의 순서', () => {
  test('걷기부터 몸 굳히기까지 하나씩, 하면 바로 다음', () => {
    const guide = new Guide(1);
    for (const now of STEPS) {
      expect(step(guide)).toBe(now);
      guide.did(0, now);
    }
    expect(step(guide)).toBeNull();
    expect(step(guide, solo({}, { pieces: 3 }))).toBe('run');
  });

  test('어떤 순서로 해도 이미 한 단계는 다시 나오지 않는다', () => {
    for (const order of orders(STEPS)) {
      const guide = new Guide(1);
      const done: GuideStep[] = [];
      for (const d of order) {
        guide.did(0, d);
        done.push(d);
        expect(step(guide), order.join()).toBe(STEPS.find((s) => !done.includes(s)) ?? null);
      }
    }
  });

  test('걷기는 옮겨 간 거리의 합이 1 m일 때', () => {
    const guide = new Guide(1);
    guide.walked(0, 0.5);
    guide.walked(0, 0.49);
    expect(step(guide)).toBe('walk');
    guide.walked(0, 0.01);
    expect(step(guide)).toBe('place');
  });

  test('걷기와 놓기는 할 때까지 남는다', () => {
    const guide = new Guide(1);
    expect(step(guide, SCENE, 100)).toBe('walk');
    expect(step(guide)).toBe('walk');
    guide.did(0, 'walk');
    expect(step(guide, SCENE, 100)).toBe('place');
    expect(step(guide)).toBe('place');
  });

  test('바꾸기·돌리기·몸 굳히기는 보이는 동안만 6초를 세고 넘어간다', () => {
    const guide = after('walk');
    expect(step(guide, SCENE, 6)).toBe('place');
    guide.did(0, 'place');
    for (const [now, next] of [['cycle', 'rotate'], ['rotate', 'freeze'], ['freeze', null]] as const) {
      expect(step(guide, SCENE, 5.9)).toBe(now);
      expect(step(guide, SCENE, 0.1), '5.9초').toBe(now);
      expect(step(guide, SCENE, 0), '6초').toBe(next);
    }
  });

  test('작동할 때가 되어도 안 한 단계가 먼저이고, 넘어간 뒤에 작동이 나온다', () => {
    const enough = solo({}, { pieces: 3 });
    for (const [i, now] of STEPS.entries()) expect(step(after(...STEPS.slice(0, i)), enough), now).toBe(now);
    const guide = after('walk', 'place', 'cycle', 'rotate');
    expect([step(guide, enough, 6), step(guide, enough, 0)]).toEqual(['freeze', 'run']);
  });

  test('작동은 인원 + 2개부터, 또는 60초 남았을 때부터 나오고 줄어도 남는다', () => {
    for (const [players, enough] of [[1, 3], [2, 4], [4, 6]]) {
      const scene = (pieces: number, secondsLeft = 150): GuideScene => ({ ...SCENE, pieces, secondsLeft, seats: Array.from({ length: players }, () => SEAT) });
      const ready = () => {
        const guide = new Guide(players);
        for (let i = 0; i < players; i++) for (const s of STEPS) guide.did(i, s);
        return guide;
      };
      const all = (hint: GuideStep | null) => Array.from({ length: players }, () => hint);
      const steps = (guide: Guide, now: GuideScene) => guide.update(FRAME, now).map((h) => h?.step ?? null);
      const byPieces = ready();
      expect(steps(byPieces, scene(enough - 1))).toEqual(all(null));
      expect(steps(byPieces, scene(enough))).toEqual(all('run'));
      expect(steps(byPieces, scene(0))).toEqual(all('run'));
      const byTime = ready();
      expect(steps(byTime, scene(0, 61))).toEqual(all(null));
      expect(steps(byTime, scene(0, 60))).toEqual(all('run'));
    }
  });

  test('누가 길게 눌러 작동하면 모두에게 끝, 시간이 다 된 작동은 아님', () => {
    const repair = solo({}, { phase: 'repair', secondsLeft: 30 });
    const guide = after(...STEPS);
    expect(step(guide, solo({}, { secondsLeft: 0 }))).toBe('run');
    expect(step(guide, repair)).toBe('run');
    guide.ranByHand();
    expect(step(guide, repair)).toBeNull();
  });
});

describe('GD-2 상황별 규칙', () => {
  test('자리가 나빠 거절되면 이동 키와 빈 곳으로, 고스트가 풀리면 다시 놓기', () => {
    const guide = after('walk');
    const bad = solo({ badSpot: true });
    expect(look(guide, bad)?.text, '누르기 전').toBe('놓기');
    guide.rejected(0);
    expect(look(guide, bad)).toEqual({ step: 'place', text: '빈 곳으로', keys: ['W', 'A', 'S', 'D'], pad: false });
    expect(look(guide)).toEqual({ step: 'place', text: '놓기', keys: ['F'], pad: false });
    expect(look(guide, bad)?.text, '다시 누르기 전').toBe('놓기');
  });

  const SPOTS: [GuideStep, GuideStep[], Partial<Seat>, string][] = [
    ['place', ['walk'], { badSpot: true }, '놓기'],
    ['cycle', ['walk', 'place'], { badSpot: true }, '부품 바꾸기'],
    ['rotate', ['walk', 'place', 'cycle'], { badSpot: true }, '돌리기'],
    ['freeze', ['walk', 'place', 'cycle', 'rotate'], { noRoom: true }, '몸 굳히기'],
  ];

  test.each(SPOTS)('%s: 눌러도 소용없는 자리에 0.3초 서 있으면 빈 곳으로, 되는 자리에 올 때까지 걸어도 그대로', (now, before, bad, text) => {
    const guide = after(...before);
    const stand = solo({ ...bad, moving: false });
    const pass = solo({ ...bad, moving: true });
    expect(look(guide, pass, 5)?.text, '걷는 동안').toBe(text);
    expect(look(guide, stand, 0.29)?.text, '0.29초').toBe(text);
    expect(look(guide, pass, 0)?.text, '다시 걸으면 처음부터 셈').toBe(text);
    expect(look(guide, stand, 0.29)?.text).toBe(text);
    expect(look(guide, stand, 0.02), '0.31초').toEqual({ step: now, text: '빈 곳으로', keys: ['W', 'A', 'S', 'D'], pad: false });
    expect(look(guide, pass)?.text, '걸어 나오는 동안').toBe('빈 곳으로');
    expect(look(guide)?.text, '되는 자리').toBe(text);
    expect(look(guide, pass)?.text, '다시 지나가는 동안').toBe(text);
    expect(look(guide, solo({ moving: false }), 5)?.text, '되는 자리에 서 있으면').not.toBe('빈 곳으로');
  });

  test.each(SPOTS)('%s: 거절되면 걷는 중이어도 바로 빈 곳으로', (now, before, bad) => {
    const guide = after(...before);
    look(guide, solo(bad));
    guide.rejected(0);
    expect(look(guide, solo(bad))).toMatchObject({ step: now, text: '빈 곳으로' });
  });

  test('안내가 없을 때 거절된 것은 잊어서, 나중에 걷는 동안 빈 곳으로가 뜨지 않는다', () => {
    const guide = after(...STEPS);
    const out = solo({ badSpot: true, partsLeft: 0 });
    guide.rejected(0);
    expect(look(guide, solo({ badSpot: true }))).toBeNull();
    expect(look(guide, out)).toMatchObject({ step: 'cycle', text: '부품 바꾸기' });
    guide.rejected(0);
    expect(look(guide, out), '안내가 있을 때 거절되면').toMatchObject({ step: 'cycle', text: '빈 곳으로' });
  });

  test('놓을 자리만 나쁘면 몸 굳히기는 그대로이고, 굳을 자리만 나쁘면 놓기는 그대로', () => {
    expect(look(after('walk', 'place', 'cycle', 'rotate'), solo({ badSpot: true, moving: false }), 1)?.text).toBe('몸 굳히기');
    for (const done of [['walk'], ['walk', 'place'], ['walk', 'place', 'cycle']] as GuideStep[][]) expect(look(after(...done), solo({ noRoom: true, moving: false }), 1)?.text, done.join()).not.toBe('빈 곳으로');
  });

  test('걷기·풀기·작동은 자리와 상관없고, 떨어진 부품의 바꾸기는 굳을 자리와 상관없다', () => {
    const bad = { badSpot: true, noRoom: true, moving: false };
    expect(look(new Guide(1), solo(bad), 1)?.text).toBe('걷기');
    expect(look(after('walk'), solo({ ...bad, releasePresses: 1 }), 1)?.text).toBe('풀기');
    expect(look(after(...STEPS), solo(bad, { pieces: 3 }), 1)?.text).toBe('길게: 작동!');
    expect(look(after('walk', 'cycle'), solo({ ...bad, badSpot: false, partsLeft: 0 }), 1)?.text).toBe('부품 바꾸기');
  });

  test('빈 곳으로가 보이는 동안은 6초를 세지 않지만, 작동할 때가 되면 센다', () => {
    const stand = { badSpot: true, noRoom: true, moving: false };
    const guide = after('walk', 'place');
    expect(look(guide, solo(stand), 100)).toMatchObject({ step: 'cycle', text: '빈 곳으로' });
    expect(look(guide, SCENE, 5.9)?.text, '되는 자리에 오면 6초를 다 보여 줌').toBe('부품 바꾸기');
    expect(look(guide, SCENE, 0.1)?.text).toBe('부품 바꾸기');
    expect(look(guide)?.text).toBe('돌리기');
    const enough = solo(stand, { pieces: 3 });
    const waiting = after('walk', 'place');
    for (const now of ['cycle', 'rotate', 'freeze']) expect(look(waiting, enough, 6)).toMatchObject({ step: now, text: '빈 곳으로' });
    expect(step(waiting, enough), '서 있기만 해도 작동은 나옴').toBe('run');
    const first = after('walk');
    for (let i = 0; i < 4; i++) expect(look(first, enough, 100), '놓기는 할 때까지').toMatchObject({ step: 'place', text: '빈 곳으로' });
  });

  test('고른 부품이 떨어지면 이미 했거나 넘어갔어도 부품 바꾸기, 바꾸면 하던 단계로', () => {
    const out = solo({ partsLeft: 0, badSpot: false });
    expect(step(new Guide(1), out), '걷기가 먼저').toBe('walk');
    const guide = after('walk', 'cycle');
    guide.rejected(0);
    expect(look(guide, out)).toMatchObject({ step: 'cycle', text: '부품 바꾸기' });
    expect(step(guide)).toBe('place');
    const passed = after('walk', 'place', 'rotate', 'freeze');
    step(passed, SCENE, 6);
    expect(step(passed)).toBeNull();
    expect(step(passed, out, 100)).toBe('cycle');
    expect(step(passed, out)).toBe('cycle');
  });

  test('놓을 부품이 없으면 놓기·바꾸기·돌리기를 건너뛰고, 다시 생기면 돌아온다', () => {
    const none = solo({ partsLeft: 0 }, { kindsLeft: 0 });
    const guide = after('walk');
    expect(step(guide, none)).toBe('freeze');
    expect(step(guide)).toBe('place');
    guide.did(0, 'place');
    expect(step(guide, none)).toBe('freeze');
    expect(step(guide, solo({}, { kindsLeft: 1 })), '한 종류').toBe('rotate');
    expect(step(guide)).toBe('cycle');
  });

  test('굳어 있는 동안에는 남은 누름 수만큼 풀기, 풀리면 하던 단계로', () => {
    const guide = after('freeze');
    expect(look(guide, solo({ releasePresses: 2 }))).toEqual({ step: 'release', text: '풀기', keys: ['C', 'C'], pad: false });
    expect(look(guide, solo({ releasePresses: 1 }))).toEqual({ step: 'release', text: '풀기', keys: ['C'], pad: false });
    guide.did(0, 'release');
    expect(step(guide)).toBe('walk');
  });

  test('풀기는 6초 뒤에 작동이 나올 때만 자리를 내준다', () => {
    const still = { releasePresses: 2 };
    const guide = after('freeze');
    expect(step(guide, solo(still), 100)).toBe('release');
    expect(step(guide, solo(still)), '작동할 때가 아님').toBe('release');
    expect(step(guide, solo(still, { pieces: 3 }))).toBe('run');
    guide.ranByHand();
    expect(step(guide, solo(still, { phase: 'repair', secondsLeft: 30 })), '작동해 본 뒤의 수리').toBe('release');
    const early = after('freeze');
    expect(step(early, solo(still, { pieces: 3 }), 5.9)).toBe('release');
    expect(step(early, solo(still, { pieces: 3 }), 0.1)).toBe('release');
    expect(step(early, solo(still, { pieces: 3 }))).toBe('run');
    const knows = after('freeze', 'release');
    expect(step(knows, solo(still))).toBeNull();
    expect(step(knows, solo(still, { pieces: 3 }))).toBe('run');
  });

  test('끊기면 안내가 없고, 이어지면 남은 초까지 그대로', () => {
    const guide = after('walk', 'place');
    expect(step(guide, SCENE, 4)).toBe('cycle');
    expect(step(guide, solo({ device: null }), 100)).toBeNull();
    expect(look(guide, solo({ device: 'pad3' }), 2)).toMatchObject({ step: 'cycle', keys: ['X'], pad: true });
    expect(step(guide)).toBe('rotate');
  });

  test('끊긴 동안 서 있던 시간도 세어서, 소용없는 자리에서 이어지면 바로 빈 곳으로', () => {
    const guide = after('walk');
    const bad = { badSpot: true, moving: false };
    expect(look(guide, solo({ ...bad, device: null }), 1)).toBeNull();
    expect(look(guide, solo(bad))?.text).toBe('빈 곳으로');
    const leaving = { badSpot: true, moving: true };
    expect(look(guide, solo({ ...leaving, device: null }))).toBeNull();
    expect(look(guide, solo(leaving))?.text, '걸어 나오다 잠깐 끊겨도').toBe('빈 곳으로');
  });

  test('진행은 사람마다 따로', () => {
    const guide = new Guide(3);
    guide.did(1, 'walk');
    guide.walked(2, 5);
    guide.did(2, 'place');
    const scene = { ...SCENE, seats: [SEAT, SEAT, SEAT] };
    expect(guide.update(FRAME, scene).map((h) => h?.step)).toEqual(['walk', 'place', 'cycle']);
  });
});

describe('GD-6 첫 작동', () => {
  const run = (nudge: NudgeResult | null, lastChance = false, seat: Partial<Seat> = {}) => solo({ nudge, ...seat }, { phase: 'action', secondsLeft: 0, lastChance });

  test('입김이 통하면 놓기 키와 입김, 마지막 기회에 멀면 빨간 표시로', () => {
    const guide = new Guide(1);
    expect(look(guide, run('far'))).toBeNull();
    expect(look(guide, run('miss'))).toBeNull();
    for (const away of ['far', 'miss'] as const) expect(look(guide, run(away, true))).toEqual({ step: 'mark', text: '빨간 표시로!', keys: [], pad: false });
    expect(look(guide, run('ok', true))).toEqual({ step: 'puff', text: '입김!', keys: ['F'], pad: false });
    expect(look(guide, run('ok'))).toMatchObject({ step: 'puff' });
  });

  test('작동하는 동안에는 서 있는 자리가 나빠도 입김과 빨간 표시로가 그대로다', () => {
    const guide = new Guide(1);
    const bad = { badSpot: true, noRoom: true, moving: false };
    expect(look(guide, run('ok', false, bad), 1)?.text).toBe('입김!');
    expect(look(guide, run('far', true, bad), 1)?.text).toBe('빨간 표시로!');
  });

  test('스쳐 지나가도 0.5초는 남고, 더는 못 쓰면 바로 사라진다', () => {
    const guide = new Guide(1);
    expect(step(guide, run('ok'))).toBe('puff');
    expect(step(guide, run('miss'), 0.49)).toBe('puff');
    expect(step(guide, run('far'), 0.02)).toBeNull();
    for (const over of ['used', 'frozen', 'closed', null] as const) {
      expect(step(guide, run('ok'))).toBe('puff');
      expect(step(guide, run(over, true)), String(over)).toBeNull();
      expect(step(guide, run('far')), '남은 시간도 지움').toBeNull();
    }
  });

  test('한 번 쓰면 다음 작동에서도 안 나오고, 끊긴 사람에게도 없다', () => {
    const guide = new Guide(1);
    expect(step(guide, run('ok', false, { device: null }))).toBeNull();
    guide.did(0, 'puff');
    expect(step(guide, run('ok', true))).toBeNull();
    expect(step(guide, run('far', true))).toBeNull();
  });
});

test('GD-7 첫 목표의 빌드·수리·작동에서만 나온다', () => {
  const guide = new Guide(1);
  const at = (phase: Phase, goalIndex: number) => step(guide, solo({ nudge: 'ok' }, { phase, goalIndex, lastChance: true }), 0);
  expect(PHASES.filter((phase) => at(phase, 0) !== null)).toEqual(['build', 'repair', 'action']);
  for (const goalIndex of [1, 2]) expect(PHASES.filter((phase) => at(phase, goalIndex) !== null)).toEqual([]);
});

test('GD-3 기기마다 키 그림이 다르다', () => {
  const keys = (device: DeviceId) =>
    [after(), after('walk'), after('walk', 'place'), after('walk', 'place', 'cycle'), after('walk', 'place', 'cycle', 'rotate')].map((guide) => look(guide, solo({ device }))?.keys);
  const pad = [['왼스틱'], ['A'], ['X'], ['LB', 'RB'], ['Y']];
  expect(DEVICE_ORDER.map(keys)).toEqual([
    [['W', 'A', 'S', 'D'], ['F'], ['R'], ['Q', 'E'], ['C']],
    [['↑', '←', '↓', '→'], ['/'], [';'], [',', '.'], ["'"]],
    pad,
    pad,
    pad,
    pad,
  ]);
  const runKeys = DEVICE_ORDER.map((device) => look(after(...STEPS), solo({ device }, { pieces: 3 })));
  expect(runKeys.map((h) => h?.keys)).toEqual([['Space'], ['Enter'], ['Start'], ['Start'], ['Start'], ['Start']]);
  expect(runKeys.every((h) => h?.text === '길게: 작동!')).toBe(true);
  expect(runKeys.map((h) => h?.pad)).toEqual([false, false, true, true, true, true]);
});

test('GD-4 기기가 둘이면 마지막으로 쓴 것, 안 썼으면 키보드', () => {
  const pick = (devices: DeviceId[], used: Partial<Record<DeviceId, number>>) => lastUsed(devices, (d) => used[d] ?? 0);
  expect(pick(['kb-left', 'pad0'], {})).toBe('kb-left');
  expect(pick(['pad0', 'kb-left'], {})).toBe('kb-left');
  expect(pick(['kb-left', 'pad0'], { pad0: 5 })).toBe('pad0');
  expect(pick(['kb-left', 'pad0'], { pad0: 5, 'kb-left': 6 })).toBe('kb-left');
  expect(pick(['kb-left', 'pad0'], { pad0: 6, 'kb-left': 6 }), '같은 프레임').toBe('kb-left');
  expect(pick(['pad0'], { 'kb-left': 9 })).toBe('pad0');
  expect(pick([], {})).toBeNull();
});

describe('GD-2 고스트로 보는 나쁜 자리', () => {
  const ME = 1;
  const OPEN = { index: ME, x: 0, z: 2, fx: 1, fz: 0, walk: 0 };
  const ASIDE = { ...OPEN, z: 3 };
  const WALL = { ...OPEN, x: 4.6, z: 3.2 };
  const CHAIR = { ...OPEN, x: 2.5, z: 1 };
  const SHELF = { ...OPEN, x: -4, z: -0.5, fx: 0, fz: -1 };
  const BLOCKED: [string, PartKind, typeof OPEN, string, (build: BuildState) => void][] = [
    ['벽', 'fan', WALL, PROBLEM_LABELS.bounds, () => {}],
    ['가구', 'fan', CHAIR, PROBLEM_LABELS.blocked, () => {}],
    ['굳은 몸', 'fan', OPEN, PROBLEM_LABELS.body, (build) => void build.freeze(0, { ...OPEN, index: 0, x: 1 })],
    ['놓은 부품', 'fan', OPEN, '집기', (build) => void addPlacement(build.layout, 'ping_pong_ball', 4, 8, 0, 0)],
    ['책장 위에 놓은 책', 'seesaw', SHELF, PROBLEM_LABELS.height, (build) => void addPlacement(build.layout, 'book', -18, -6, 2000, 0)],
  ];

  function standing(kind: PartKind, at = OPEN): BuildState {
    const build = new BuildState(GOALS[0], 2);
    build.players[ME].kind = kind;
    build.updateGhost(ME, at);
    return build;
  }

  function useUp(build: BuildState, kind: PartKind): void {
    for (let gx = -16; build.budget(kind) > 0; gx += 6) addPlacement(build.layout, kind, gx, -8, 0, 0);
  }

  test('제 색이면 괜찮고, 벽 앞이나 놓은 부품 앞이면 나쁘고, 굳으면 보지 않는다', () => {
    const build = standing('ramp');
    expect([build.players[ME].ghost?.state, build.badSpot(ME)]).toEqual(['place', false]);
    build.act(ME);
    expect([build.updateGhost(ME, OPEN)?.state, build.badSpot(ME)]).toEqual(['pick', true]);
    build.freeze(ME, OPEN);
    expect([build.updateGhost(ME, OPEN), build.badSpot(ME)]).toEqual([null, false]);
    const wall = standing('ramp', WALL);
    expect([wall.players[ME].ghost?.state, wall.badSpot(ME)]).toEqual(['reject', true]);
  });

  test.each(BLOCKED)('%s 앞은 고른 부품을 남이 다 써도 나쁘고, 빈 곳에서만 괜찮다', (_, kind, at, reason, block) => {
    const build = standing(kind, at);
    block(build);
    for (const left of [1, 0]) {
      if (left === 0) useUp(build, kind);
      expect([build.budget(kind), build.updateGhost(ME, at)?.reason, build.badSpot(ME)]).toEqual([left, reason, true]);
      expect([build.updateGhost(ME, ASIDE)?.reason, build.badSpot(ME)]).toEqual([left > 0 ? null : PROBLEM_LABELS.budget, false]);
    }
  });

  test.each(BLOCKED)('%s 앞에 서서 고른 부품이 떨어지면 빈 곳으로가 남고, 빈 곳에 오면 부품 바꾸기', (_, kind, at, _reason, block) => {
    const build = standing(kind, at);
    block(build);
    const guide = after('walk', 'place', 'cycle');
    const see = (spot: typeof OPEN, moving: boolean, dt?: number) => {
      build.updateGhost(ME, spot);
      return look(guide, solo({ partsLeft: build.budget(kind), badSpot: build.badSpot(ME), moving }), dt);
    };
    expect(see(at, false, 1)).toMatchObject({ step: 'rotate', text: '빈 곳으로' });
    useUp(build, kind);
    expect(see(at, false, 1)).toMatchObject({ step: 'cycle', text: '빈 곳으로' });
    expect(see(at, true)?.text, '걸어 나오는 동안').toBe('빈 곳으로');
    expect(see(ASIDE, true)).toMatchObject({ step: 'cycle', text: '부품 바꾸기' });
    expect(see(ASIDE, false, 5)?.text, '빈 곳에 서 있으면').toBe('부품 바꾸기');
    expect(see(at, true)?.text, '다시 지나가는 동안').toBe('부품 바꾸기');
  });

  test('부품을 놓고 그 앞에 서 있는 동안 다음에 고른 것도 떨어지면, 비킬 때까지 빈 곳으로', () => {
    const build = standing('ping_pong_ball');
    expect(build.act(ME)).toBe('place');
    const { kind } = build.players[ME];
    if (!kind) throw new Error('고른 부품');
    expect([build.updateGhost(ME, OPEN)?.state, build.badSpot(ME)]).toEqual(['pick', true]);
    useUp(build, kind);
    expect([build.players[ME].kind, build.budget(kind)]).toEqual([kind, 0]);
    expect([build.updateGhost(ME, OPEN)?.state, build.badSpot(ME)]).toEqual(['pick', true]);
    const guide = after('walk', 'place', 'cycle');
    const seat = () => solo({ partsLeft: build.budget(kind), badSpot: build.badSpot(ME), moving: false });
    expect(look(guide, seat(), 1)).toMatchObject({ step: 'cycle', text: '빈 곳으로' });
    build.updateGhost(ME, ASIDE);
    expect(look(guide, seat())).toMatchObject({ step: 'cycle', text: '부품 바꾸기' });
  });
});

test('GD-2 굳을 자리가 있는지가 실제로 굳는지와 같다', () => {
  const [goal] = GOALS;
  const seen = { pillar: 0, slope: 0, none: 0 };
  for (const z of [1, 1.5, 2.6]) {
    for (let x = -4.4; x <= 4.4; x += 0.4) {
      for (const [fx, fz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const build = new BuildState(goal, 1);
        const c = { ...spawnCharacter(0, goal.room), x, z, fx, fz };
        build.players[0].kind = 'domino_set';
        build.updateGhost(0, c);
        build.act(0);
        c.x += fx * 0.9;
        c.z += fz * 0.9;
        const can = build.canFreeze(0, c);
        build.freeze(0, c);
        const { pose } = build.players[0];
        expect(can, `${x},${z} ${fx},${fz}`).toBe(pose !== null);
        seen[pose ?? 'none'] += 1;
      }
    }
  }
  expect(Math.min(...Object.values(seen)), JSON.stringify(seen)).toBeGreaterThan(3);
});

test('GD-2 굳을 자리를 잴 때는 내 몸만 빼고 본다', () => {
  const build = new BuildState(GOALS[0], 2);
  const [first, second] = [0, 1].map((index) => ({ ...spawnCharacter(index, GOALS[0].room), x: 0, z: 1.5, fx: 1, fz: 0 }));
  expect([build.canFreeze(1, second), build.freeze(0, first).feedback]).toEqual([true, 'freeze']);
  expect([build.canFreeze(1, second), build.freeze(1, second).feedback], '남이 굳은 자리').toEqual([false, 'reject']);
  second.x = 2;
  expect([build.freeze(1, second).feedback, build.players[1].pose, build.pressesToRelease(1, second)], '내가 굳은 자리').toEqual(['freeze', 'pillar', 2]);
  expect([build.freeze(1, second).feedback, build.players[1].pose, build.pressesToRelease(1, second)]).toEqual(['freeze', 'slope', 1]);
});

test('GD-3 풀릴 때까지 남은 누름 수가 실제로 누르는 수와 같다', () => {
  const [goal] = GOALS;
  const spots = [[0, 1.5], [-4.6, -3.6], [4.6, 3.6], [-1.5, 1.75], [2.25, 0.5], [0, -1.5], [-3.6, 1.9], [3.3, -2.6]];
  const seen = new Set<number>();
  for (const [x, z] of spots) {
    for (const [fx, fz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const build = new BuildState(goal, 1);
      const c = { ...spawnCharacter(0, goal.room), x, z, fx, fz };
      expect(build.pressesToRelease(0, c)).toBe(0);
      while (build.freeze(0, c).feedback === 'freeze') {
        const expected = build.pressesToRelease(0, c);
        seen.add(expected);
        const copy = new BuildState(goal, 1);
        copy.restore(build.layout);
        let presses = 0;
        while (copy.players[0].pose) {
          copy.freeze(0, c);
          presses += 1;
        }
        expect(expected, `${x},${z} ${fx},${fz}`).toBe(presses);
      }
    }
  }
  expect([...seen].sort()).toEqual([1, 2]);
});
