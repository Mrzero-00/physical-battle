// 첫 판 안내 규칙 (사람마다 지금 보여 줄 할 일 하나 고르기)
import { DEVICES, keysOf, type DeviceId, type KeyAction } from '../input/devices';
import type { NudgeResult } from '../sim/nudge';
import type { Phase } from './Game';

export type GuideStep = 'walk' | 'place' | 'cycle' | 'rotate' | 'freeze' | 'pose' | 'release' | 'run' | 'puff' | 'mark';

export interface Hint {
  step: GuideStep;
  text: string;
  keys: string[];
  pad: boolean;
}

export interface Seat {
  device: DeviceId | null;
  frozen: boolean;
  otherPose: boolean;
  partsLeft: number;
  badSpot: boolean;
  noRoom: boolean;
  moving: boolean;
  nudge: NudgeResult | null;
}

export interface GuideScene {
  phase: Phase;
  goalIndex: number;
  kindsLeft: number;
  pieces: number;
  secondsLeft: number;
  lastChance: boolean;
  seats: Seat[];
}

interface Progress {
  done: Set<GuideStep>;
  shown: Map<GuideStep, number>;
  walked: number;
  still: number;
  stuck: boolean;
  puffLeft: number;
}

const WALK_METERS = 1;
const STEP_SECONDS = 6;
const POSE_SECONDS = 3;
const EXTRA_PIECES = 2;
const RUN_SECONDS = 60;
const PUFF_SECONDS = 0.5;
const STILL_SECONDS = 0.3;

const HINTS: Record<GuideStep, { text: string; key: KeyAction | null }> = {
  walk: { text: '걷기', key: 'move' },
  place: { text: '놓기', key: 'place' },
  cycle: { text: '부품 바꾸기', key: 'cycle' },
  rotate: { text: '돌리기', key: 'rotate' },
  freeze: { text: '몸 굳히기', key: 'freeze' },
  pose: { text: '자세 바꾸기', key: 'cycle' },
  release: { text: '풀기', key: 'freeze' },
  run: { text: '길게: 작동!', key: 'run' },
  puff: { text: '입김!', key: 'place' },
  mark: { text: '빨간 표시로!', key: null },
};
const BLOCKED: { text: string; key: KeyAction } = { text: '빈 곳으로', key: 'move' };
const NEEDS: Partial<Record<GuideStep, 'badSpot' | 'noRoom'>> = { place: 'badSpot', cycle: 'badSpot', rotate: 'badSpot', freeze: 'noRoom' };

export class Guide {
  private readonly progress: Progress[];
  private runOpen = false;
  private ran = false;

  constructor(players: number) {
    this.progress = Array.from({ length: players }, () => ({ done: new Set(), shown: new Map(), walked: 0, still: 0, stuck: false, puffLeft: 0 }));
  }

  get placed(): boolean {
    return this.progress.some((p) => p.done.has('place'));
  }

  did(player: number, step: GuideStep): void {
    this.progress[player].done.add(step);
  }

  walked(player: number, meters: number): void {
    const p = this.progress[player];
    p.walked += meters;
    if (p.walked >= WALK_METERS) p.done.add('walk');
  }

  rejected(player: number): void {
    this.progress[player].stuck = true;
  }

  ranByHand(): void {
    this.ran = true;
  }

  update(dt: number, scene: GuideScene): (Hint | null)[] {
    const building = scene.phase === 'build' || scene.phase === 'repair';
    if (scene.goalIndex !== 0 || (!building && scene.phase !== 'action')) return scene.seats.map(() => null);
    if (building && (scene.pieces >= scene.seats.length + EXTRA_PIECES || scene.secondsLeft <= RUN_SECONDS)) this.runOpen = true;
    return scene.seats.map((seat, i) => {
      const p = this.progress[i];
      p.still = seat.moving ? 0 : p.still + dt;
      if (!seat.device) return null;
      const step = building ? this.buildStep(p, seat, scene.kindsLeft) : this.helpStep(p, seat, scene.lastChance, dt);
      const need = step ? NEEDS[step] : undefined;
      p.stuck = need !== undefined && seat[need] && (p.stuck || p.still >= STILL_SECONDS);
      if (!step) return null;
      if (!p.stuck || this.runOpen) p.shown.set(step, (p.shown.get(step) ?? 0) + dt);
      const { text, key } = p.stuck ? BLOCKED : HINTS[step];
      const keys = key ? keysOf(seat.device, key) : [];
      return { step, text, keys, pad: DEVICES[seat.device].pad !== null };
    });
  }

  private buildStep(p: Progress, seat: Seat, kindsLeft: number): GuideStep | null {
    const todo = (step: GuideStep) => !p.done.has(step);
    const shown = (step: GuideStep) => p.shown.get(step) ?? 0;
    const fresh = (step: GuideStep) => todo(step) && shown(step) < STEP_SECONDS;
    const run = this.runOpen && !this.ran ? 'run' : null;
    if (seat.frozen) {
      if (run && (!todo('release') || shown('pose') + shown('release') >= STEP_SECONDS)) return run;
      if (seat.otherPose && todo('pose') && shown('pose') < POSE_SECONDS) return 'pose';
      return todo('release') ? 'release' : null;
    }
    if (todo('walk')) return 'walk';
    if (kindsLeft > 0) {
      if (seat.partsLeft === 0) return 'cycle';
      if (todo('place')) return 'place';
      if (kindsLeft > 1 && fresh('cycle')) return 'cycle';
      if (fresh('rotate')) return 'rotate';
    }
    return fresh('freeze') ? 'freeze' : run;
  }

  private helpStep(p: Progress, seat: Seat, lastChance: boolean, dt: number): GuideStep | null {
    const near = seat.nudge === 'ok';
    const away = seat.nudge === 'far' || seat.nudge === 'miss';
    p.puffLeft = near ? PUFF_SECONDS : away ? p.puffLeft - dt : 0;
    if (p.done.has('puff') || (!near && !away)) return null;
    if (p.puffLeft > 0) return 'puff';
    return lastChance ? 'mark' : null;
  }
}
