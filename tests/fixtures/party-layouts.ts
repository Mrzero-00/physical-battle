// 4인 배치 (촛불 해법에 굳은 몸 4개, 부품 15개 + 구경하는 4명)
import type { Layout } from '../../src/sim/layout';
import { ART_STRESS } from './art-stress';

export const FOUR_BODIES: Layout = {
  placements: [
    { id: 1, kind: 'domino_set', gx: -9, gz: -8, yMm: 0, rot: 0 },
    { id: 2, kind: 'domino_set', gx: -2, gz: -8, yMm: 0, rot: 0 },
    { id: 3, kind: 'fan', gx: 9, gz: -8, yMm: 0, rot: 3 },
  ],
  bodies: [
    { player: 0, pose: 'pillar', gx: 3, gz: -8, yMm: 0, rot: 0 },
    { player: 1, pose: 'slope', gx: -10, gz: 12, yMm: 0, rot: 20 },
    { player: 2, pose: 'pillar', gx: -2, gz: 9, yMm: 0, rot: 20 },
    { player: 3, pose: 'slope', gx: 8, gz: 11, yMm: 0, rot: 20 },
  ],
};

export const FOUR_SPECTATORS: Layout = { placements: ART_STRESS.placements, bodies: [] };
