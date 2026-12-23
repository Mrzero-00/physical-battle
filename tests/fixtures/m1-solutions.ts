// M1 해법 배치 (결정론 시뮬레이션으로 성공을 확인한 배치)
import type { GoalId } from '../../src/sim/data/goals';
import type { Layout } from '../../src/sim/layout';
import type { JudgeReason } from '../../src/sim/run';

export interface SolutionFixture {
  name: string;
  goal: GoalId;
  reason: JudgeReason;
  minStars: number;
  layout: Layout;
}

export const M1_SOLUTIONS: SolutionFixture[] = [
  {
    name: '선풍기 바람',
    goal: 'candle_out',
    reason: 'wind',
    minStars: 1,
    layout: { placements: [{ id: 1, kind: 'fan', gx: 10, gz: -8, yMm: 0, rot: 4 }], bodies: [] },
  },
  {
    name: '도미노 두 줄 → 기둥 몸 → 선풍기',
    goal: 'candle_out',
    reason: 'wind',
    minStars: 3,
    layout: {
      placements: [
        { id: 1, kind: 'domino_set', gx: -9, gz: -8, yMm: 0, rot: 0 },
        { id: 2, kind: 'domino_set', gx: -2, gz: -8, yMm: 0, rot: 0 },
        { id: 3, kind: 'fan', gx: 9, gz: -8, yMm: 0, rot: 3 },
      ],
      bodies: [{ player: 0, pose: 'pillar', gx: 3, gz: -8, yMm: 0, rot: 0 }],
    },
  },
  {
    name: '스프링으로 불꽃 직격',
    goal: 'candle_out',
    reason: 'flame',
    minStars: 1,
    layout: { placements: [{ id: 1, kind: 'spring_pad', gx: 8, gz: -8, yMm: 0, rot: 2 }], bodies: [] },
  },
  {
    name: '스프링으로 촛불 쓰러뜨리기',
    goal: 'candle_out',
    reason: 'tilt',
    minStars: 1,
    layout: { placements: [{ id: 1, kind: 'spring_pad', gx: 7, gz: -8, yMm: 0, rot: 2 }], bodies: [] },
  },
  {
    name: '날아가는 자동차',
    goal: 'wake_grandpa',
    reason: 'impact',
    minStars: 1,
    layout: { placements: [{ id: 1, kind: 'spring_pad', gx: 0, gz: 6, yMm: 0, rot: 0 }], bodies: [] },
  },
  {
    name: '판자 벽으로 꺾기',
    goal: 'tv_on',
    reason: 'button',
    minStars: 1,
    layout: { placements: [{ id: 1, kind: 'plank', gx: -16, gz: 12, yMm: 0, rot: 19 }], bodies: [] },
  },
];
