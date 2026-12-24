// 빌드 단계 상태 (플레이어별 선택 부품·회전·고스트, 놓기·집기, 몸 굳히기와 자세)
import type { GoalDef } from '../sim/data/goals';
import { POSE_ORDER, type PartKind, type PoseKind } from '../sim/data/parts';
import {
  PROBLEM_LABELS,
  addPlacement,
  budgetKinds,
  budgetLeft,
  checkPose,
  cloneLayout,
  emptyLayout,
  removePlacement,
  resolveAction,
  setFrozenBody,
  toGrid,
  type FrozenBody,
  type Layout,
} from '../sim/layout';
import { normRot, yawCos, yawSin } from '../sim/math';
import { facingRot, type Character } from './characters';

const REACH = 0.9;
const SHIFT_CELLS = 2;
const STEPS = Array.from({ length: SHIFT_CELLS * 2 + 1 }, (_, i) => i - SHIFT_CELLS);
const SHIFTS = STEPS.flatMap((x) => STEPS.map((z) => ({ x, z }))).filter(({ x, z }) => x * x + z * z <= SHIFT_CELLS * SHIFT_CELLS);

type Cell = Pick<FrozenBody, 'gx' | 'gz'>;

export interface Ghost {
  kind: PartKind | null;
  gx: number;
  gz: number;
  yMm: number;
  rot: number;
  state: 'place' | 'pick' | 'reject';
  valid: boolean;
  reason: string | null;
  pickId: number | null;
  targetGx: number;
  targetGz: number;
}

export interface PlayerBuild {
  kind: PartKind | null;
  rot: number;
  pose: PoseKind | null;
  lastPose: PoseKind;
  home: Cell;
  ghost: Ghost | null;
}

export type BuildFeedback = 'place' | 'pick' | 'reject' | 'freeze' | 'unfreeze' | 'cycle' | 'rotate' | null;

function cellOf(c: Character): Cell {
  return { gx: toGrid(c.x), gz: toGrid(c.z) };
}

export class BuildState {
  layout: Layout = emptyLayout();
  readonly players: PlayerBuild[];

  constructor(
    readonly goal: GoalDef,
    playerCount: number,
  ) {
    const kinds = budgetKinds(goal);
    this.players = Array.from({ length: playerCount }, (_, i) => ({ kind: kinds[i % kinds.length] ?? null, rot: 0, pose: null, lastPose: POSE_ORDER[0], home: { gx: 0, gz: 0 }, ghost: null }));
  }

  snapshot(): Layout {
    return cloneLayout(this.layout);
  }

  restore(layout: Layout): void {
    this.layout = cloneLayout(layout);
    this.players.forEach((p, i) => {
      const body = this.body(i);
      if (body) p.home = { gx: body.gx, gz: body.gz };
      this.setBody(i, body);
    });
  }

  body(i: number): FrozenBody | null {
    return this.layout.bodies.find((b) => b.player === i) ?? null;
  }

  private setBody(i: number, body: FrozenBody | null): void {
    const p = this.players[i];
    p.pose = body && body.pose;
    if (body) p.lastPose = body.pose;
    setFrozenBody(this.layout, body, i);
  }

  private settle(i: number, pose: PoseKind, { gx, gz }: Cell, rot: number): FrozenBody | null {
    const cost = ({ x, z }: { x: number; z: number }) => x * x + z * z + (x * yawCos(rot) - z * yawSin(rot)) / 100;
    const shift = [...SHIFTS].sort((a, b) => cost(a) - cost(b)).find(({ x, z }) => checkPose(pose, gx + x, gz + z, rot, this.goal, this.layout, i).ok);
    return shift ? { player: i, pose, gx: gx + shift.x, gz: gz + shift.z, yMm: 0, rot } : null;
  }

  private settleFrom(i: number, first: number, home: Cell, rot: number): FrozenBody | null {
    for (let k = 0; k < POSE_ORDER.length; k++) {
      const body = this.settle(i, POSE_ORDER[(first + k) % POSE_ORDER.length], home, rot);
      if (body) return body;
    }
    return null;
  }

  private otherBody(i: number): FrozenBody | null {
    const body = this.body(i);
    const next = body && this.settleFrom(i, POSE_ORDER.indexOf(body.pose) + 1, this.players[i].home, body.rot);
    return next && next.pose !== body.pose ? next : null;
  }

  private ensureKind(p: PlayerBuild): void {
    if (p.kind && budgetLeft(this.goal, this.layout, p.kind) > 0) return;
    const next = budgetKinds(this.goal).find((k) => budgetLeft(this.goal, this.layout, k) > 0);
    if (next) p.kind = next;
  }

  updateGhost(i: number, c: Character): Ghost | null {
    const p = this.players[i];
    if (p.pose) {
      p.ghost = null;
      return null;
    }
    const gx = toGrid(c.x + c.fx * REACH);
    const gz = toGrid(c.z + c.fz * REACH);
    const action = resolveAction(this.goal, this.layout, p.kind, gx, gz, p.rot);
    if (action.type === 'pick') {
      const q = action.placement;
      p.ghost = { kind: q.kind, gx: q.gx, gz: q.gz, yMm: q.yMm, rot: q.rot, state: 'pick', valid: true, reason: '집기', pickId: q.id, targetGx: gx, targetGz: gz };
    } else if (action.type === 'place') {
      p.ghost = { kind: p.kind, gx, gz, yMm: Math.round(action.check.y * 1000), rot: p.rot, state: 'place', valid: true, reason: null, pickId: null, targetGx: gx, targetGz: gz };
    } else {
      const check = action.check;
      p.ghost = {
        kind: p.kind,
        gx,
        gz,
        yMm: check ? Math.round(check.y * 1000) : 0,
        rot: p.rot,
        state: 'reject',
        valid: false,
        reason: check?.problem ? PROBLEM_LABELS[check.problem] : '남은 부품 없음',
        pickId: null,
        targetGx: gx,
        targetGz: gz,
      };
    }
    return p.ghost;
  }

  act(i: number): BuildFeedback {
    const p = this.players[i];
    const g = p.ghost;
    if (p.pose || !g) return 'reject';
    if (g.state === 'pick' && g.pickId !== null) {
      const again = resolveAction(this.goal, this.layout, p.kind, g.targetGx, g.targetGz, p.rot);
      if (again.type !== 'pick' || again.placement.id !== g.pickId) return 'reject';
      const removed = removePlacement(this.layout, g.pickId);
      if (!removed) return 'reject';
      p.kind = removed.kind;
      p.rot = removed.rot;
      return 'pick';
    }
    if (g.state === 'place' && p.kind && g.kind === p.kind && g.rot === p.rot) {
      const action = resolveAction(this.goal, this.layout, p.kind, g.gx, g.gz, p.rot);
      if (action.type !== 'place' || Math.round(action.check.y * 1000) !== g.yMm) return 'reject';
      addPlacement(this.layout, p.kind, g.gx, g.gz, g.yMm, p.rot);
      this.ensureKind(p);
      return 'place';
    }
    return 'reject';
  }

  cycle(i: number): BuildFeedback {
    const p = this.players[i];
    const body = this.body(i);
    if (body) {
      const next = this.otherBody(i);
      if (next) this.setBody(i, next);
      return next ? 'freeze' : 'reject';
    }
    const kinds = budgetKinds(this.goal).filter((k) => budgetLeft(this.goal, this.layout, k) > 0);
    if (kinds.length === 0) return 'reject';
    const at = p.kind ? kinds.indexOf(p.kind) : -1;
    p.kind = kinds[(at + 1) % kinds.length];
    return 'cycle';
  }

  rotate(i: number, dir: number): BuildFeedback {
    const p = this.players[i];
    const body = this.body(i);
    if (body) {
      const turned = this.settle(i, body.pose, p.home, normRot(body.rot + dir));
      if (!turned) return 'reject';
      this.setBody(i, turned);
    } else p.rot = normRot(p.rot + dir);
    return 'rotate';
  }

  freeze(i: number, c: Character): BuildFeedback {
    if (this.body(i)) {
      this.setBody(i, null);
      return 'unfreeze';
    }
    const body = this.bodyFor(i, c);
    if (!body) return 'reject';
    this.players[i].home = cellOf(c);
    this.setBody(i, body);
    return 'freeze';
  }

  private bodyFor(i: number, c: Character): FrozenBody | null {
    return this.settleFrom(i, POSE_ORDER.indexOf(this.players[i].lastPose), cellOf(c), facingRot(c));
  }

  badSpot(i: number): boolean {
    const { ghost } = this.players[i];
    return ghost !== null && ghost.state !== 'place' && ghost.reason !== PROBLEM_LABELS.budget;
  }

  canFreeze(i: number, c: Character): boolean {
    return this.bodyFor(i, c) !== null;
  }

  otherPose(i: number): PoseKind | null {
    return this.otherBody(i)?.pose ?? null;
  }

  budget(kind: PartKind): number {
    return budgetLeft(this.goal, this.layout, kind);
  }
}
