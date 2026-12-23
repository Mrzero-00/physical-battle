// 부품 한두 개짜리 약한 배치 (처음 하는 사람이 놓을 법하고 그냥 두면 실패함)
import type { GoalId } from '../../src/sim/data/goals';
import type { Layout, Placement } from '../../src/sim/layout';

export interface WeakLayout {
  name: string;
  goal: GoalId;
  layout: Layout;
}

function weak(name: string, goal: GoalId, ...parts: Omit<Placement, 'id' | 'yMm'>[]): WeakLayout {
  return { name, goal, layout: { placements: parts.map((p, i) => ({ id: i + 1, yMm: 0, ...p })), bodies: [] } };
}

export const WEAK_LAYOUTS: WeakLayout[] = [
  weak('선풍기가 한 칸 옆', 'candle_out', { kind: 'fan', gx: 9, gz: -9, rot: 4 }),
  weak('스프링이 두 칸 앞', 'candle_out', { kind: 'spring_pad', gx: 5, gz: -8, rot: 2 }),
  weak('도미노 뒤에 선풍기', 'candle_out', { kind: 'domino_set', gx: -2, gz: -8, rot: 0 }, { kind: 'fan', gx: 9, gz: -8, rot: 3 }),
  weak('자동차가 비껴가는 오리', 'wake_grandpa', { kind: 'squeaky_duck', gx: 2, gz: 8, rot: 0 }),
  weak('도미노 옆에 오리', 'wake_grandpa', { kind: 'domino_set', gx: 0, gz: 7, rot: 18 }, { kind: 'squeaky_duck', gx: 3, gz: 12, rot: 0 }),
  weak('각도가 틀린 판자', 'tv_on', { kind: 'plank', gx: -16, gz: 12, rot: 18 }),
  weak('길을 막은 도미노', 'tv_on', { kind: 'domino_set', gx: -8, gz: 11, rot: 0 }),
  weak('길을 막은 자동차', 'tv_on', { kind: 'toy_car', gx: -4, gz: 11, rot: 9 }),
];

export const ENDLESS_ROLL: WeakLayout = weak('최대 틱까지 구르는 공', 'candle_out', { kind: 'seesaw', gx: 10, gz: -11, rot: 7 });
