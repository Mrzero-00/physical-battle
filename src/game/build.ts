// 빌드 단계 상태 (플레이어별 선택 부품·회전·고스트, 놓기·집기·몸 굳히기)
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
  type Layout,
} from '../sim/layout';
import { GRID, normRot } from '../sim/math';
import { facingRot, type Character } from './characters';

const REACH = 0.9;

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
  ghost: Ghost | null;
  freezes: number;
}

export type BuildFeedback = 'place' | 'pick' | 'reject' | 'freeze' | 'unfreeze' | 'cycle' | 'rotate' | null;

export class BuildState {
  layout: Layout = emptyLayout();
  readonly players: PlayerBuild[];

  constructor(
    readonly goal: GoalDef,
    playerCount: number,
  ) {
    const kinds = budgetKinds(goal);
    this.players = Array.from({ length: playerCount }, (_, i) => ({ kind: kinds[i % kinds.length] ?? null, rot: 0, pose: null, ghost: null, freezes: 0 }));
  }

  snapshot(): Layout {
    return cloneLayout(this.layout);
  }

  restore(layout: Layout): void {
    this.layout = cloneLayout(layout);
    this.players.forEach((p, i) => {
      const body = this.layout.bodies.find((b) => b.player === i);
      p.pose = body ? body.pose : null;
    });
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
    if (p.pose) return 'reject';
    const kinds = budgetKinds(this.goal).filter((k) => budgetLeft(this.goal, this.layout, k) > 0);
    if (kinds.length === 0) return 'reject';
    const at = p.kind ? kinds.indexOf(p.kind) : -1;
    p.kind = kinds[(at + 1) % kinds.length];
    return 'cycle';
  }

  rotate(i: number, dir: number): BuildFeedback {
    const p = this.players[i];
    if (p.pose) return 'reject';
    p.rot = normRot(p.rot + dir);
    return 'rotate';
  }

  freeze(i: number, c: Character): { feedback: BuildFeedback; snapped: { x: number; z: number } | null } {
    const p = this.players[i];
    const order: (PoseKind | null)[] = [...POSE_ORDER, null];
    const start = p.pose ? order.indexOf(p.pose) + 1 : 0;
    const gx = toGrid(c.x);
    const gz = toGrid(c.z);
    const rot = facingRot(c);
    for (let step = 0; step < order.length; step++) {
      const next = order[(start + step) % order.length];
      if (next === null) {
        const was = p.pose;
        p.pose = null;
        setFrozenBody(this.layout, null, i);
        return { feedback: was ? 'unfreeze' : 'reject', snapped: null };
      }
      const check = checkPose(next, gx, gz, rot, this.goal, this.layout, i);
      if (!check.ok) continue;
      p.pose = next;
      p.freezes += 1;
      setFrozenBody(this.layout, { player: i, pose: next, gx, gz, yMm: 0, rot }, i);
      return { feedback: 'freeze', snapped: { x: gx * GRID, z: gz * GRID } };
    }
    return { feedback: 'reject', snapped: null };
  }

  badSpot(i: number): boolean {
    const { kind, ghost } = this.players[i];
    if (!ghost || ghost.state === 'place') return false;
    return ghost.state === 'pick' || (kind !== null && this.budget(kind) > 0);
  }

  canFreeze(i: number, c: Character): boolean {
    return this.posesThatFit(i, c, POSE_ORDER).length > 0;
  }

  pressesToRelease(i: number, c: Character): number {
    const { pose } = this.players[i];
    return pose ? 1 + this.posesThatFit(i, c, POSE_ORDER.slice(POSE_ORDER.indexOf(pose) + 1)).length : 0;
  }

  private posesThatFit(i: number, c: Character, poses: PoseKind[]): PoseKind[] {
    return poses.filter((pose) => checkPose(pose, toGrid(c.x), toGrid(c.z), facingRot(c), this.goal, this.layout, i).ok);
  }

  budget(kind: PartKind): number {
    return budgetLeft(this.goal, this.layout, kind);
  }
}
