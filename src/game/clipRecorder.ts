// 클립 녹화기 (되는 영상 형식 고르기, 녹화 시작·끝·실패 확인, 파일 이름과 내려받기)
import { GAME_NAME } from '../brand';

const VIDEO_BITS = 4_000_000;
const AUDIO_BITS = 128_000;
const WAIT_MS = 3000;
const KEEP_URL_MS = 60_000;

const FORMATS = [
  { type: 'video/mp4', video: 'avc1.640028', audio: 'mp4a.40.2' },
  { type: 'video/webm', video: 'vp9', audio: 'opus' },
  { type: 'video/webm', video: 'vp8', audio: 'opus' },
];

type Format = (typeof FORMATS)[number];

function mimeOf({ type, video, audio }: Format, sound: boolean): string {
  return `${type};codecs=${sound ? `${video},${audio}` : video}`;
}

export class ClipRecorder {
  state: 'idle' | 'starting' | 'recording' | 'packing' | 'done' | 'failed' = 'idle';
  file: Blob | null = null;
  private readonly broken = new Set<Format>();
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private used: Format | null = null;
  private waitingSince = 0;

  constructor(private readonly recorderClass: () => typeof MediaRecorder | undefined = () => globalThis.MediaRecorder) {}

  private pick(sound: boolean): Format | null {
    const Recorder = this.recorderClass();
    return (Recorder && FORMATS.find((f) => !this.broken.has(f) && Recorder.isTypeSupported(mimeOf(f, sound)))) ?? null;
  }

  format(sound: boolean): string | null {
    const found = this.pick(sound);
    return found && mimeOf(found, sound);
  }

  start(stream: MediaStream, now: number): void {
    this.cancel();
    const sound = stream.getAudioTracks().length > 0;
    const Recorder = this.recorderClass();
    this.stream = stream;
    this.used = this.pick(sound);
    this.waitingSince = now;
    this.state = 'starting';
    if (!Recorder || !this.used) return this.fail();
    const { type } = this.used;
    const parts: Blob[] = [];
    try {
      const recorder = new Recorder(stream, { mimeType: mimeOf(this.used, sound), videoBitsPerSecond: VIDEO_BITS, audioBitsPerSecond: AUDIO_BITS });
      this.recorder = recorder;
      const current = (react: () => void) => () => {
        if (this.recorder === recorder) react();
      };
      recorder.onstart = current(() => {
        this.state = 'recording';
      });
      recorder.ondataavailable = ({ data }) => parts.push(data);
      recorder.onerror = current(() => this.fail());
      recorder.onstop = current(() => {
        const file = new Blob(parts, { type });
        if (this.state !== 'packing' || file.size === 0) return this.fail();
        this.release();
        this.file = file;
        this.state = 'done';
      });
      recorder.start();
    } catch {
      this.fail();
    }
  }

  stop(now: number): void {
    this.state = 'packing';
    this.waitingSince = now;
    this.recorder?.stop();
  }

  update(now: number): void {
    if ((this.state === 'starting' || this.state === 'packing') && now - this.waitingSince > WAIT_MS) this.fail();
  }

  cancel(): void {
    this.release();
    this.file = null;
    this.state = 'idle';
  }

  private fail(): void {
    if (this.used) this.broken.add(this.used);
    this.release();
    this.state = 'failed';
  }

  private release(): void {
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    this.stream?.getVideoTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}

export function clipName(goal: string, success: boolean, type: string, at: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = two(at.getMonth() + 1) + two(at.getDate());
  const time = two(at.getHours()) + two(at.getMinutes()) + two(at.getSeconds());
  const words = [GAME_NAME, goal, success ? '성공' : '실패'].map((word) => word.replaceAll(' ', ''));
  return `${words.join('_')}_${day}-${time}.${type.split('/')[1]}`;
}

export function saveFile(file: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), KEEP_URL_MS);
}
