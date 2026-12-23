// 클립 촬영 (클립 화면에 그리기, 소리 연결, 녹화 진행과 그만두는 이유, 진단)
import type { Sfx } from '../audio/Sfx';
import { CLIP_SIZE, drawPlates, layoutClip, measureWith, type ClipView, type Label, type Plate } from '../render/clipOverlay';
import type { RunOutcome } from '../sim/run';
import type { ClipPlan } from './clipPlan';
import { ClipRecorder, clipName, saveFile } from './clipRecorder';

export type ClipState = 'idle' | 'ready' | 'run' | 'card' | 'file';
export type ClipProblem = 'cancelled' | 'hidden' | 'slow' | 'recorder' | 'mismatch';

export interface ClipDiagnostics {
  state: ClipState;
  format: string | null;
  from: number;
  to: number;
  planned: number;
  seconds: number;
  sound: boolean;
  hash: string | null;
  matches: boolean | null;
  target: { x: number; y: number } | null;
  texts: { text: string; size: number; x: number; y: number; width: number; height: number }[];
  file: { name: string; bytes: number } | null;
  problem: ClipProblem | null;
  saved: number;
}

const FRAME_RATE = 30;
const SOUND_WAIT_MS = 300;
const LONGEST_SECONDS = 18;

export class ClipStudio {
  state: ClipState = 'idle';
  plan: ClipPlan = { from: 0, to: 0, fast: null, seconds: 0 };
  sound = false;
  file: ClipDiagnostics['file'] = null;
  problem: ClipProblem | null = null;
  matches: boolean | null = null;
  private readonly recorder = new ClipRecorder();
  private readonly ctx: CanvasRenderingContext2D;
  private readonly labels = new Map<string, Label>();
  private plates: Plate[] = [];
  private seconds = 0;
  private openedAt = 0;
  private rolledAt: number | null = null;
  private hash: string | null = null;
  private saved = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly picture: HTMLCanvasElement,
    private readonly sfx: Sfx,
  ) {
    Object.assign(canvas, CLIP_SIZE);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Missing 2d context');
    this.ctx = ctx;
  }

  get format(): string | null {
    if (typeof this.canvas.captureStream !== 'function') return null;
    return this.recorder.format(true) ?? this.recorder.format(false);
  }

  get packed(): boolean {
    return this.recorder.state === 'done';
  }

  get left(): number {
    return Math.max(0, this.plan.seconds - this.seconds);
  }

  open(plan: ClipPlan): void {
    this.plan = plan;
    this.state = 'ready';
    this.file = null;
    this.problem = null;
    this.hash = null;
    this.matches = null;
    this.labels.clear();
    this.seconds = 0;
    this.rolledAt = null;
    this.openedAt = performance.now();
    this.canvas.hidden = false;
  }

  update(): ClipProblem | null {
    const now = performance.now();
    this.recorder.update(now);
    if (this.recorder.state === 'failed') return 'recorder';
    if (this.state === 'ready') {
      if (this.rolledAt === null && !(this.sfx.waking && now - this.openedAt < SOUND_WAIT_MS)) this.roll(now);
      else if (this.recorder.state === 'recording') this.state = 'run';
    }
    if (this.rolledAt !== null && this.state !== 'file') this.seconds = (now - this.rolledAt) / 1000;
    return this.seconds > LONGEST_SECONDS ? 'slow' : null;
  }

  private roll(now: number): void {
    const sound = this.sfx.openTap();
    this.sound = sound.length > 0;
    this.rolledAt = now;
    this.recorder.start(new MediaStream([...this.canvas.captureStream(FRAME_RATE).getVideoTracks(), ...sound]), now);
  }

  finish(): void {
    this.state = 'file';
    this.recorder.stop(performance.now());
  }

  end(problem: ClipProblem | null, hash: string, expected: Pick<RunOutcome, 'hash' | 'success'>, goal: string): void {
    const { file } = this.recorder;
    this.hash = hash;
    this.matches = hash === expected.hash;
    this.problem = problem ?? (this.matches ? null : 'mismatch');
    if (file && !this.problem) {
      const name = clipName(goal, expected.success, file.type, new Date());
      saveFile(file, name);
      this.file = { name, bytes: file.size };
      this.saved += 1;
    }
    this.recorder.cancel();
    this.sfx.closeTap();
    this.canvas.hidden = true;
    this.state = 'idle';
  }

  draw(view: ClipView): void {
    this.plates = layoutClip(view, measureWith(this.ctx), this.seconds, this.labels);
    this.ctx.drawImage(this.picture, 0, 0, CLIP_SIZE.width, CLIP_SIZE.height);
    drawPlates(this.ctx, this.plates);
  }

  diagnostics(target: ClipDiagnostics['target']): ClipDiagnostics {
    const { state, plan, seconds, sound, hash, matches, file, problem, saved } = this;
    const texts = state === 'idle' ? [] : this.plates.flatMap((p) => p.runs.map(({ text, size, x, y, width }) => ({ text, size, x, y: y - size, width, height: size })));
    return { state, format: this.format, from: plan.from, to: plan.to, planned: plan.seconds, seconds, sound, hash, matches, target, texts, file, problem, saved };
  }
}
