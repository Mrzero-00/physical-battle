// CL-3·CL-9·CL-10·GD-8 클립 촬영 테스트 (소리 기다리기, 녹화가 시작돼야 작동 시작, 시간 제한, 저장하거나 버리는 규칙, 가려졌던 글자)
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Sfx } from '../../src/audio/Sfx';
import { ClipStudio } from '../../src/game/clipStudio';

const PLAN = { from: 10, to: 400, fast: null, seconds: 9 };
const SAVED = { hash: 'abc', success: true };

class FakeRecorder {
  static made: FakeRecorder[] = [];
  static isTypeSupported = () => true;
  onstart = () => {};
  onstop = () => {};
  onerror = () => {};
  ondataavailable = (_: { data: Blob }) => {};
  state = 'recording';

  constructor(readonly stream: { tracks: string[] }) {
    FakeRecorder.made.push(this);
  }

  start() {}

  stop() {
    this.state = 'inactive';
  }

  deliver() {
    this.ondataavailable({ data: new Blob(['클립']) });
    this.onstop();
  }
}

class FakeStream {
  constructor(readonly tracks: string[]) {}
  getVideoTracks = () => [] as MediaStreamTrack[];
  getAudioTracks = () => this.tracks.filter((t) => t === 'sound');
}

let now = 0;
let links: { download: string; href: string }[] = [];

function studio(sfx: { waking: boolean; sound: boolean }) {
  const canvas = { hidden: true, getContext: () => ({}), captureStream: () => ({ getVideoTracks: () => ['picture'] }) };
  const closeTap = vi.fn();
  const fake = { get waking() { return sfx.waking; }, openTap: () => (sfx.sound ? ['sound'] : []), closeTap };
  const clips = new ClipStudio(canvas as unknown as HTMLCanvasElement, {} as HTMLCanvasElement, fake as unknown as Sfx);
  clips.open(PLAN);
  return { clips, canvas, closeTap };
}

function rolling(sfx = { waking: false, sound: true }) {
  const made = studio(sfx);
  made.clips.update();
  const recorder = FakeRecorder.made.at(-1) as FakeRecorder;
  recorder.onstart();
  made.clips.update();
  return { ...made, recorder };
}

function packed() {
  const made = rolling();
  made.clips.finish();
  made.recorder.deliver();
  return made;
}

beforeEach(() => {
  now = 1000;
  links = [];
  FakeRecorder.made = [];
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('MediaStream', FakeStream);
  vi.stubGlobal('window', { setTimeout: () => 0 });
  vi.stubGlobal('document', {
    createElement: () => {
      const link = { download: '', href: '', click: () => links.push(link) };
      return link;
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('시작', () => {
  test('소리가 풀리는 중이면 0.3초까지만 기다린다', () => {
    const sfx = { waking: true, sound: false };
    const { clips } = studio(sfx);
    now += 299;
    clips.update();
    expect(FakeRecorder.made).toHaveLength(0);
    now += 1;
    clips.update();
    expect(FakeRecorder.made.map((r) => r.stream.tracks)).toEqual([['picture']]);
    expect(clips.sound).toBe(false);
  });

  test('기다리는 동안 소리가 풀리면 소리와 함께 녹화한다', () => {
    const sfx = { waking: true, sound: false };
    const { clips } = studio(sfx);
    now += 100;
    clips.update();
    Object.assign(sfx, { waking: false, sound: true });
    clips.update();
    expect(FakeRecorder.made.map((r) => r.stream.tracks)).toEqual([['picture', 'sound']]);
    expect(clips.sound).toBe(true);
  });

  test('녹화기가 시작을 알려야 작동을 진행한다', () => {
    const { clips, canvas } = studio({ waking: false, sound: true });
    for (let i = 0; i < 5; i++) {
      now += 100;
      clips.update();
    }
    expect([clips.state, canvas.hidden]).toEqual(['ready', false]);
    FakeRecorder.made[0].onstart();
    expect(clips.update()).toBeNull();
    expect(clips.state).toBe('run');
  });
});

describe('그만두는 이유', () => {
  test('녹화 시간이 18초를 넘으면 slow, 파일을 만드는 동안은 재지 않는다', () => {
    const { clips } = rolling();
    now += 18_000;
    expect(clips.update()).toBeNull();
    now += 1;
    expect(clips.update()).toBe('slow');
    const other = rolling();
    now += 17_000;
    other.clips.update();
    other.clips.finish();
    now += 2000;
    expect(other.clips.update()).toBeNull();
    expect(other.clips.left).toBe(0);
  });

  test('녹화기가 실패하면 recorder', () => {
    const { clips, recorder } = rolling();
    recorder.onerror();
    expect(clips.update()).toBe('recorder');
  });
});

describe('끝', () => {
  test('해시가 같으면 한 번 저장하고 정리한다', () => {
    const { clips, canvas, closeTap } = packed();
    expect(clips.packed).toBe(true);
    clips.end(null, 'abc', SAVED, 'TV 켜기');
    expect(clips.diagnostics(null)).toMatchObject({ state: 'idle', hash: 'abc', matches: true, problem: null, saved: 1, file: { bytes: 6 } });
    expect(links.map((l) => l.download)).toEqual([clips.file?.name]);
    expect(clips.file?.name).toMatch(/^인간장치_TV켜기_성공_\d{4}-\d{6}\.mp4$/);
    expect(canvas.hidden).toBe(true);
    expect(closeTap).toHaveBeenCalledTimes(1);
  });

  test('해시가 다르면 다 만든 파일도 버리고, 그만둔 이유가 있으면 그 이유를 남긴다', () => {
    const different = packed();
    different.clips.end(null, 'xyz', SAVED, 'TV 켜기');
    expect(different.clips.diagnostics(null)).toMatchObject({ state: 'idle', hash: 'xyz', matches: false, problem: 'mismatch', saved: 0, file: null });
    const stopped = rolling();
    stopped.clips.end('cancelled', 'xyz', SAVED, 'TV 켜기');
    expect(stopped.clips.diagnostics(null)).toMatchObject({ state: 'idle', matches: false, problem: 'cancelled', saved: 0, file: null });
    expect(stopped.recorder.state).toBe('inactive');
    expect(links).toEqual([]);
  });

  test('다시 열면 앞의 결과를 지운다', () => {
    const { clips } = packed();
    clips.end(null, 'abc', SAVED, 'TV 켜기');
    expect(clips.file).not.toBeNull();
    clips.open(PLAN);
    expect(clips.diagnostics(null)).toMatchObject({ state: 'ready', hash: null, matches: null, problem: null, file: null, seconds: 0 });
  });
});

test('GD-8 가려졌던 이름표는 클립의 1초 뒤에 돌아오고, 새 클립은 앞 클립의 것을 잊는다', () => {
  const ctx = new Proxy({ measureText: (text: string) => ({ width: text.length * 20 }) }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
  const canvas = { getContext: () => ctx, captureStream: () => ({ getVideoTracks: () => ['picture'] }) };
  const clips = new ClipStudio(canvas as unknown as HTMLCanvasElement, {} as HTMLCanvasElement, { openTap: () => [] } as unknown as Sfx);
  const named = (x: number, y: number) => {
    clips.draw({ goal: 'TV 켜기', stages: 1, fast: false, heads: [{ x, y }], calls: [], grandpa: null, stuck: null, card: null });
    return clips.diagnostics(null).texts.some((t) => t.text === 'P1');
  };
  const later = (ms: number) => {
    now += ms;
    clips.update();
  };
  clips.open(PLAN);
  clips.update();
  expect([named(640, 400), named(200, 120)]).toEqual([true, false]);
  later(900);
  expect(named(640, 400)).toBe(false);
  later(100);
  expect(named(640, 400)).toBe(true);
  expect(named(200, 120)).toBe(false);
  clips.open(PLAN);
  expect(named(640, 400)).toBe(true);
});
