// CL-3 클립 녹화기 테스트 (형식 고르기, 시작·끝·취소, 실패하면 이유와 다음 형식, 파일 이름)
import { beforeEach, describe, expect, test } from 'vitest';
import { ClipRecorder, clipName } from '../../src/game/clipRecorder';

const MP4 = 'video/mp4;codecs=avc1.640028,mp4a.40.2';
const VP9 = 'video/webm;codecs=vp9,opus';
const VP8 = 'video/webm;codecs=vp8,opus';

class FakeRecorder {
  static supported: string[] = [];
  static broken: 'new' | 'start' | null = null;
  static made: FakeRecorder[] = [];
  static isTypeSupported = (type: string) => FakeRecorder.supported.includes(type.split(';')[0] + (/vp\d/.exec(type)?.[0] ?? ''));
  onstart: (() => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  state = 'inactive';

  constructor(readonly stream: MediaStream, readonly options: MediaRecorderOptions) {
    if (FakeRecorder.broken === 'new') throw new Error('NotSupportedError');
    FakeRecorder.made.push(this);
  }

  start() {
    if (FakeRecorder.broken === 'start') throw new Error('InvalidStateError');
    this.state = 'recording';
  }

  stop() {
    this.state = 'inactive';
  }
}

function fakeStream(sound = true) {
  const stopped: string[] = [];
  const track = (kind: string) => ({ kind, stop: () => stopped.push(kind) });
  const video = [track('video')];
  const audio = sound ? [track('audio')] : [];
  return { stopped, stream: { getVideoTracks: () => video, getAudioTracks: () => audio, getTracks: () => [...video, ...audio] } as unknown as MediaStream };
}

function recorder() {
  return new ClipRecorder(() => FakeRecorder as unknown as typeof MediaRecorder);
}

function started(clip = recorder(), sound = true) {
  const { stream, stopped } = fakeStream(sound);
  clip.start(stream, 0);
  const fake = FakeRecorder.made.at(-1) as FakeRecorder;
  return { clip, fake, stopped };
}

beforeEach(() => {
  FakeRecorder.supported = ['video/mp4', 'video/webmvp9', 'video/webmvp8'];
  FakeRecorder.broken = null;
  FakeRecorder.made = [];
});

describe('CL-3 형식 고르기', () => {
  test('mp4, vp9, vp8 순서로 되는 첫 형식을 쓰고 없으면 null이다', () => {
    const clip = recorder();
    expect(clip.format(true)).toBe(MP4);
    FakeRecorder.supported = ['video/webmvp9', 'video/webmvp8'];
    expect(clip.format(true)).toBe(VP9);
    FakeRecorder.supported = ['video/webmvp8'];
    expect(clip.format(true)).toBe(VP8);
    FakeRecorder.supported = [];
    expect(clip.format(true)).toBeNull();
    expect(new ClipRecorder(() => undefined).format(true), '녹화 기능이 없는 브라우저').toBeNull();
  });

  test('소리가 없으면 소리 코덱을 뺀 이름으로 고르고 녹화한다', () => {
    expect(recorder().format(false)).toBe('video/mp4;codecs=avc1.640028');
    expect(started(undefined, false).fake.options.mimeType).toBe('video/mp4;codecs=avc1.640028');
    expect(started().fake.options.mimeType).toBe(MP4);
  });
});

describe('CL-3 녹화', () => {
  test('시작을 알리면 녹화 중이 되고, 끝내면 조각을 이어 붙인 파일이 나온다', async () => {
    const { clip, fake, stopped } = started();
    expect(clip.state).toBe('starting');
    fake.onstart?.();
    expect(clip.state).toBe('recording');
    clip.stop(1000);
    expect([clip.state, fake.state]).toEqual(['packing', 'inactive']);
    fake.ondataavailable?.({ data: new Blob(['클']) });
    fake.ondataavailable?.({ data: new Blob(['립']) });
    fake.onstop?.();
    expect(clip.state).toBe('done');
    expect(clip.file?.type).toBe('video/mp4');
    expect(await clip.file?.text()).toBe('클립');
    expect(stopped, '화면을 잡던 트랙을 놓아줌').toContain('video');
  });

  test('취소하면 파일이 없고, 늦게 온 신호도 무시하며, 같은 형식을 다시 쓴다', () => {
    const { clip, fake, stopped } = started();
    fake.onstart?.();
    clip.cancel();
    fake.ondataavailable?.({ data: new Blob(['클립']) });
    fake.onstop?.();
    expect([clip.state, clip.file, fake.state]).toEqual(['idle', null, 'inactive']);
    expect(stopped).toContain('video');
    expect(clip.format(true)).toBe(MP4);
    expect(started(clip).clip.state, '바로 다시 녹화').toBe('starting');
  });
});

describe('CL-3 실패하면 파일 대신 failed이고 다음에는 다른 형식을 쓴다', () => {
  const cases: [string, (clip: ClipRecorder, fake: FakeRecorder) => void][] = [
    ['시작 신호가 3초 넘게 없음', (clip) => clip.update(3001)],
    [
      '녹화 중 오류',
      (_, fake) => {
        fake.onstart?.();
        fake.onerror?.();
        fake.ondataavailable?.({ data: new Blob(['클립']) });
        fake.onstop?.();
      },
    ],
    [
      '녹화가 저절로 끝남',
      (_, fake) => {
        fake.onstart?.();
        fake.ondataavailable?.({ data: new Blob(['클립']) });
        fake.onstop?.();
      },
    ],
    [
      '빈 파일',
      (clip, fake) => {
        fake.onstart?.();
        clip.stop(1000);
        fake.ondataavailable?.({ data: new Blob([]) });
        fake.onstop?.();
      },
    ],
    [
      '파일 만들기가 3초 넘게 걸림',
      (clip, fake) => {
        fake.onstart?.();
        clip.stop(1000);
        clip.update(4001);
        fake.ondataavailable?.({ data: new Blob(['클립']) });
        fake.onstop?.();
      },
    ],
    [
      '파일을 만드는 중 오류',
      (clip, fake) => {
        fake.onstart?.();
        clip.stop(1000);
        fake.onerror?.();
        fake.ondataavailable?.({ data: new Blob(['클립']) });
        fake.onstop?.();
      },
    ],
  ];
  test.each(cases)('%s', (_, breakIt) => {
    const { clip, fake, stopped } = started();
    breakIt(clip, fake);
    expect([clip.state, clip.file]).toEqual(['failed', null]);
    expect(stopped).toContain('video');
    expect(clip.format(true)).toBe(VP9);
    expect(clip.format(false), '소리가 없어도 같은 형식은 건너뜀').toBe('video/webm;codecs=vp9');
  });

  test.each(['new', 'start'] as const)('녹화기가 %s에서 오류를 냄', (where) => {
    FakeRecorder.broken = where;
    const clip = recorder();
    const { stream, stopped } = fakeStream();
    clip.start(stream, 0);
    expect(clip.state).toBe('failed');
    expect(stopped).toContain('video');
    expect(clip.format(true)).toBe(VP9);
  });

  test('3초까지는 기다리고, 녹화하는 동안은 시간을 재지 않는다', () => {
    const { clip, fake } = started();
    clip.update(3000);
    expect(clip.state).toBe('starting');
    fake.onstart?.();
    clip.update(20_000);
    expect(clip.state).toBe('recording');
    clip.stop(20_000);
    clip.update(23_000);
    expect(clip.state).toBe('packing');
  });
});

describe('파일 이름', () => {
  test('게임 이름, 목표, 결과, 월일-시분초로 짓고 띄어쓰기를 뺀다', () => {
    const at = new Date(2026, 11, 3, 9, 5, 7);
    expect(clipName('촛불 끄기', true, 'video/mp4', at)).toBe('인간장치_촛불끄기_성공_1203-090507.mp4');
    expect(clipName('TV 켜기', false, 'video/webm', at)).toBe('인간장치_TV켜기_실패_1203-090507.webm');
  });
});
