// PT-5 참가 명단 규칙 테스트 (참가·나가기·시작 표, 같은 프레임 입력, 빠른 시작, 이어받기)
import { describe, expect, test } from 'vitest';
import { keepLastUsed, quickRoster, slotConnected, takeOver, updateLobby, type LobbyPress, type LobbyResult, type Slot } from '../../src/game/party';
import { DEVICE_ORDER, type DeviceId } from '../../src/input/devices';

type Press = Partial<Record<DeviceId, Partial<LobbyPress>>>;

const LEAVE = { leave: true };
const JOIN = { join: true };
const START = { start: true };
const everything: readonly DeviceId[] = DEVICE_ORDER;

function slots(...devices: DeviceId[]): Slot[] {
  return devices.map((d) => ({ devices: [d] }));
}

function lobby(roster: Slot[], press: Press, options: { connected?: readonly DeviceId[]; ready?: boolean } = {}): LobbyResult {
  const connected = options.connected ?? everything;
  return updateLobby(roster, (d) => ({ leave: false, join: false, start: false, ...press[d] }), (d) => connected.includes(d), options.ready ?? true);
}

function names(roster: Slot[]): string[] {
  return roster.map((s) => s.devices.join('+'));
}

describe('PT-5 누른 기기별 표', () => {
  test('참가 안 함, 참가자 0명: 나가기는 없음, 놓기는 참가, 작동은 참가하고 시작', () => {
    expect(lobby([], { pad2: LEAVE })).toMatchObject({ roster: [], start: false, rejected: false, left: 0 });
    expect(lobby([], { pad2: JOIN })).toMatchObject({ roster: slots('pad2'), joined: [0], start: false });
    expect(lobby([], { pad2: START })).toMatchObject({ roster: slots('pad2'), joined: [0], start: true });
  });

  test('참가 안 함, 참가자 1명 이상: 작동 키는 참가만', () => {
    const one = slots('kb-left');
    expect(lobby(one, { 'kb-right': LEAVE })).toMatchObject({ roster: one, left: 0, start: false });
    expect(lobby(one, { 'kb-right': JOIN })).toMatchObject({ roster: slots('kb-left', 'kb-right'), joined: [1], start: false });
    expect(lobby(one, { 'kb-right': START })).toMatchObject({ roster: slots('kb-left', 'kb-right'), joined: [1], start: false });
  });

  test('참가 안 함, 빈자리 없음: 놓기와 작동 모두 거부하고 시작하지 않음', () => {
    const four = slots('kb-left', 'kb-right', 'pad1', 'pad3');
    for (const press of [JOIN, START]) expect(lobby(four, { pad0: press })).toMatchObject({ roster: four, joined: [], rejected: true, start: false });
    expect(lobby(four, { pad0: LEAVE })).toMatchObject({ roster: four, rejected: false });
  });

  test('참가함: 부품 바꾸기는 나가기, 놓기는 없음, 작동은 시작', () => {
    const two = slots('kb-left', 'pad0');
    expect(lobby(two, { 'kb-left': LEAVE })).toMatchObject({ roster: slots('pad0'), left: 1, joined: [], start: false });
    expect(lobby(two, { 'kb-left': JOIN })).toMatchObject({ roster: two, joined: [], start: false, rejected: false });
    expect(lobby(two, { pad0: START })).toMatchObject({ roster: two, start: true });
  });

  test('한 기기는 한 프레임에 한 동작: 표의 왼쪽 동작을 쓰고 없음은 건너뜀', () => {
    expect(lobby(slots('kb-left'), { 'kb-left': { ...LEAVE, ...JOIN, ...START } })).toMatchObject({ roster: [], left: 1, joined: [], start: false });
    expect(lobby(slots('kb-left'), { 'kb-left': { ...JOIN, ...START } })).toMatchObject({ roster: slots('kb-left'), start: true });
    expect(lobby([], { pad0: { ...LEAVE, ...JOIN, ...START } })).toMatchObject({ roster: slots('pad0'), start: false });
    expect(lobby([], { pad0: { ...LEAVE, ...START } })).toMatchObject({ roster: slots('pad0'), start: true });
  });
});

describe('PT-5 상황별 표', () => {
  test('같은 프레임에 여러 기기가 참가하면 기기 순서로 번호를 받고, 넘치면 거부하며 거부된 기기로는 시작하지 않음', () => {
    const all = Object.fromEntries(DEVICE_ORDER.map((d) => [d, JOIN])) as Press;
    expect(lobby([], all)).toMatchObject({ roster: slots('kb-left', 'kb-right', 'pad0', 'pad1'), joined: [0, 1, 2, 3], rejected: true, start: false });
    const three = slots('kb-left', 'kb-right', 'pad0');
    expect(lobby(three, { pad1: JOIN, pad2: START })).toMatchObject({ roster: slots('kb-left', 'kb-right', 'pad0', 'pad1'), rejected: true, start: false });
  });

  test('참가자 0명에서 한 기기는 놓기, 다른 기기는 작동이면 순서와 상관없이 둘 다 참가한 채 시작', () => {
    expect(lobby([], { 'kb-left': JOIN, pad3: START })).toMatchObject({ roster: slots('kb-left', 'pad3'), joined: [0, 1], start: true });
    expect(lobby([], { 'kb-left': START, pad3: JOIN })).toMatchObject({ roster: slots('kb-left', 'pad3'), joined: [0, 1], start: true });
  });

  test('P1이 나가는 프레임에 P2가 작동하면 P2가 P1이 되어 시작', () => {
    expect(lobby(slots('kb-left', 'pad1'), { 'kb-left': LEAVE, pad1: START })).toMatchObject({ roster: slots('pad1'), left: 1, start: true });
  });

  test('모두 나가는 프레임에 다른 기기가 작동하면 참가하고 바로 시작', () => {
    expect(lobby(slots('kb-left'), { 'kb-left': LEAVE, 'kb-right': START })).toMatchObject({ roster: slots('kb-right'), left: 1, joined: [0], start: true });
  });

  test('참가한 패드가 끊기면 바로 빠지고 번호가 당겨지며, 다시 연결되면 놓기로 참가', () => {
    const three = slots('kb-left', 'pad1', 'pad3');
    const gone = lobby(three, {}, { connected: ['kb-left', 'kb-right', 'pad3'] });
    expect(gone).toMatchObject({ roster: slots('kb-left', 'pad3'), left: 0, joined: [], start: false });
    expect(lobby(gone.roster, { pad1: JOIN })).toMatchObject({ roster: slots('kb-left', 'pad3', 'pad1'), joined: [2] });
  });

  test('나간 자리는 같은 프레임에 참가한 기기가 쓸 수 있음', () => {
    const four = slots('kb-left', 'kb-right', 'pad0', 'pad1');
    expect(lobby(four, { 'kb-right': LEAVE, pad2: JOIN })).toMatchObject({ roster: slots('kb-left', 'pad0', 'pad1', 'pad2'), left: 1, joined: [3], rejected: false });
  });

  test('물리 엔진 준비 전에는 참가와 나가기만 되고 시작하지 않음', () => {
    expect(lobby([], { pad0: START }, { ready: false })).toMatchObject({ roster: slots('pad0'), joined: [0], start: false });
    expect(lobby(slots('pad0'), { pad0: START }, { ready: false })).toMatchObject({ roster: slots('pad0'), start: false });
    expect(lobby(slots('pad0'), { pad0: LEAVE }, { ready: false })).toMatchObject({ roster: [], left: 1 });
  });

  test('빠른 시작은 M1 배정이고, 돌아올 때 자리마다 마지막으로 쓴 연결된 기기 하나만 남음', () => {
    expect(names(quickRoster(1))).toEqual(['kb-left+pad0']);
    expect(names(quickRoster(2))).toEqual(['kb-left+pad0', 'kb-right+pad1']);
    const used = (log: Partial<Record<DeviceId, number>>) => (d: DeviceId) => log[d] ?? 0;
    const all = () => true;
    expect(names(keepLastUsed(quickRoster(2), all, used({ 'kb-left': 5, 'kb-right': 9 })))).toEqual(['kb-left', 'kb-right']);
    expect(names(keepLastUsed(quickRoster(2), all, used({ 'kb-left': 5, pad0: 8, pad1: 2 })))).toEqual(['pad0', 'pad1']);
    expect(names(keepLastUsed(quickRoster(2), all, used({})))).toEqual(['kb-left', 'kb-right']);
    expect(names(keepLastUsed(quickRoster(2), all, used({ 'kb-left': 7, pad0: 7 })))).toEqual(['kb-left', 'kb-right']);
    expect(names(keepLastUsed(quickRoster(2), (d) => d !== 'pad0', used({ pad0: 8 })))).toEqual(['kb-left', 'kb-right']);
  });

  test('돌아올 때 끊긴 자리는 빠지고 번호가 당겨짐', () => {
    expect(names(keepLastUsed(slots('pad1', 'kb-left', 'pad3'), (d) => d !== 'pad1', () => 0))).toEqual(['kb-left', 'pad3']);
  });
});

describe('PT-5 끊긴 자리 이어받기', () => {
  const connected = (...gone: DeviceId[]) => (d: DeviceId) => !gone.includes(d);

  test('명단에 없는 패드가 끊긴 자리 중 가장 빠른 번호를 이어받음', () => {
    const roster = slots('kb-left', 'pad1', 'pad3');
    expect(takeOver(roster, 'pad0', connected('pad1'))).toBe(1);
    expect(takeOver(roster, 'pad0', connected('pad1', 'pad3'))).toBe(1);
    expect(takeOver(roster, 'pad0', connected('pad3'))).toBe(2);
  });

  test('끊긴 자리가 없거나 이미 명단에 있는 기기면 이어받지 않음', () => {
    const roster = slots('kb-left', 'pad1', 'pad3');
    expect(takeOver(roster, 'pad0', connected())).toBe(-1);
    expect(takeOver(roster, 'pad3', connected('pad1'))).toBe(-1);
  });

  test('명단에 없는 키보드로는 이어받지 않음', () => {
    expect(takeOver(slots('kb-left', 'pad1'), 'kb-right', connected('pad1'))).toBe(-1);
  });

  test('키보드가 함께 있는 빠른 시작 자리는 패드가 빠져도 끊긴 자리가 아님', () => {
    const [first] = quickRoster(1);
    expect(slotConnected(first, connected('pad0'))).toBe(true);
    expect(takeOver(quickRoster(1), 'pad2', connected('pad0'))).toBe(-1);
  });
});
