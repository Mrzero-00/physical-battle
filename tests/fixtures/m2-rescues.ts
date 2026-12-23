// 개입 한 번으로 결과가 바뀌는 배치와 기록 (IV-8: 살리기, 망치기, 창에서 살리기, 여유 있는 살리기)
import type { GoalId } from '../../src/sim/data/goals';
import type { Layout } from '../../src/sim/layout';
import type { NudgeRecord } from '../../src/sim/nudge';
import { M1_SOLUTIONS } from './m1-solutions';

export interface Rescue {
  name: string;
  goal: GoalId;
  effect: 'saved' | 'spoiled';
  inWindow: boolean;
  sure: boolean;
  layout: Layout;
  nudge: NudgeRecord;
}

function solved(name: string): Layout {
  const found = M1_SOLUTIONS.find((s) => s.name === name);
  if (!found) throw new Error(name);
  return found.layout;
}

export const RESCUES: Rescue[] = [
  {
    name: '빗나간 선풍기를 입김으로 돌리기',
    goal: 'candle_out',
    effect: 'saved',
    inWindow: true,
    sure: false,
    layout: { placements: [{ id: 1, kind: 'fan', gx: 0, gz: -9, yMm: 0, rot: 23 }], bodies: [] },
    nudge: { tick: 458, player: 0, kind: 'puff', xMm: -548, zMm: -1811, rot: 2 },
  },
  {
    name: 'TV 앞에 멈춘 공을 점프로 튀기기',
    goal: 'tv_on',
    effect: 'saved',
    inWindow: true,
    sure: true,
    layout: {
      placements: [
        { id: 1, kind: 'ramp', gx: -11, gz: 10, yMm: 0, rot: 9 },
        { id: 2, kind: 'ramp', gx: -12, gz: 2, yMm: 0, rot: 7 },
      ],
      bodies: [],
    },
    nudge: { tick: 919, player: 0, kind: 'stomp', xMm: -3470, zMm: 1791, rot: 12 },
  },
  {
    name: '고양이를 박수로 TV 버튼까지 몰기',
    goal: 'tv_on',
    effect: 'saved',
    inWindow: true,
    sure: true,
    layout: {
      placements: [
        { id: 1, kind: 'domino_set', gx: -8, gz: 11, yMm: 0, rot: 0 },
        { id: 2, kind: 'cat', gx: -12, gz: 8, yMm: 0, rot: 0 },
      ],
      bodies: [],
    },
    nudge: { tick: 1993, player: 0, kind: 'clap', xMm: -1800, zMm: 2600, rot: 12 },
  },
  {
    name: '판자로 가던 공을 입김으로 날리기',
    goal: 'tv_on',
    effect: 'spoiled',
    inWindow: false,
    sure: false,
    layout: solved('판자 벽으로 꺾기'),
    nudge: { tick: 72, player: 0, kind: 'puff', xMm: 2306, zMm: 3550, rot: 6 },
  },
];
