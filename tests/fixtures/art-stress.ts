// 그래픽 스트레스 배치 (촛불 목표 예산 15개 전부 + 2인 굳은 몸, AP-14)
import type { Layout } from '../../src/sim/layout';

export const ART_STRESS: Layout = {
  placements: [
    { id: 1, kind: 'domino_set', gx: -9, gz: -8, yMm: 0, rot: 0 },
    { id: 2, kind: 'domino_set', gx: -2, gz: -8, yMm: 0, rot: 0 },
    { id: 3, kind: 'fan', gx: 9, gz: -8, yMm: 0, rot: 3 },
    { id: 4, kind: 'ping_pong_ball', gx: -19, gz: 15, yMm: 0, rot: 0 },
    { id: 5, kind: 'domino_set', gx: -15, gz: 15, yMm: 0, rot: 0 },
    { id: 6, kind: 'ramp', gx: -8, gz: 15, yMm: 0, rot: 0 },
    { id: 7, kind: 'ramp', gx: -2, gz: 15, yMm: 0, rot: 0 },
    { id: 8, kind: 'plank', gx: 4, gz: 15, yMm: 0, rot: 0 },
    { id: 9, kind: 'plank', gx: 10, gz: 15, yMm: 0, rot: 0 },
    { id: 10, kind: 'book', gx: 14, gz: 15, yMm: 0, rot: 0 },
    { id: 11, kind: 'book', gx: 16, gz: 15, yMm: 0, rot: 0 },
    { id: 12, kind: 'book', gx: 18, gz: 15, yMm: 0, rot: 0 },
    { id: 13, kind: 'book', gx: -19, gz: 14, yMm: 0, rot: 0 },
    { id: 14, kind: 'seesaw', gx: 5, gz: 14, yMm: 0, rot: 0 },
    { id: 15, kind: 'spring_pad', gx: -17, gz: 13, yMm: 0, rot: 0 },
  ],
  bodies: [
    { player: 0, pose: 'pillar', gx: 3, gz: -8, yMm: 0, rot: 0 },
    { player: 1, pose: 'slope', gx: -13, gz: 13, yMm: 0, rot: 0 },
  ],
};
