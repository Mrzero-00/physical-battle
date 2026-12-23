// 세션 기록 (인원·목표 진행·별·개입·플레이테스트 지표)
import { GOALS, type GoalId } from '../sim/data/goals';

export interface GoalRecord {
  goalId: GoalId;
  title: string;
  stars: number;
  stages: number;
  runs: number;
  repairs: number;
  firstPlaceSeconds: number | null;
  freezes: number;
  nudges: number;
  saves: number;
  spoils: number;
  success: boolean;
  skipped: boolean;
}

export class Session {
  goalIndex = 0;
  readonly records: GoalRecord[];

  constructor(readonly mode: number) {
    this.records = GOALS.map((g) => ({
      goalId: g.id,
      title: g.title,
      stars: 0,
      stages: 0,
      runs: 0,
      repairs: 0,
      firstPlaceSeconds: null,
      freezes: 0,
      nudges: 0,
      saves: 0,
      spoils: 0,
      success: false,
      skipped: false,
    }));
  }

  get current(): GoalRecord {
    return this.records[this.goalIndex];
  }

  get finished(): boolean {
    return this.goalIndex >= this.records.length;
  }

  scoreSuccess(starCount: number, stages: number): number {
    const r = this.current;
    const stars = Math.max(1, starCount - (r.repairs > 0 ? 1 : 0));
    r.stars = stars;
    r.stages = stages;
    r.success = true;
    return stars;
  }

  skip(): void {
    const r = this.current;
    r.stars = 0;
    r.skipped = true;
  }

  totalStars(): number {
    return this.records.reduce((sum, r) => sum + r.stars, 0);
  }
}
