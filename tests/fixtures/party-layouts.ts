// 4인 배치 (촛불 해법에 굳은 몸 4개, 네 자세가 차례로 이어지는 배치, 카메라를 보고 한 줄로 선 네 자세, 부품 15개 + 구경하거나 굳은 4명)와 시작 공을 쳐 내는 배치기 몸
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

export const FOUR_POSES: Layout = {
  placements: [],
  bodies: [
    { player: 0, pose: 'curl', gx: -11, gz: -7, yMm: 0, rot: 0 },
    { player: 1, pose: 'bumper', gx: -1, gz: -7, yMm: 0, rot: 19 },
    { player: 2, pose: 'pillar', gx: 4, gz: -9, yMm: 0, rot: 9 },
    { player: 3, pose: 'slope', gx: 9, gz: -3, yMm: 0, rot: 7 },
  ],
};

export const POSE_ROW: Layout = {
  placements: [],
  bodies: [
    { player: 0, pose: 'pillar', gx: -10, gz: 11, yMm: 0, rot: 20 },
    { player: 1, pose: 'slope', gx: -5, gz: 11, yMm: 0, rot: 20 },
    { player: 2, pose: 'bumper', gx: 2, gz: 11, yMm: 0, rot: 20 },
    { player: 3, pose: 'curl', gx: 8, gz: 11, yMm: 0, rot: 20 },
  ],
};

export const BELLY_BUMP: Layout = { placements: [], bodies: [{ player: 0, pose: 'bumper', gx: -6, gz: -9, yMm: 0, rot: 17 }] };

export const FOUR_SPECTATORS: Layout = { placements: ART_STRESS.placements, bodies: [] };

export const FOUR_STUCK: Layout = {
  placements: ART_STRESS.placements,
  bodies: [
    { player: 0, pose: 'bumper', gx: -13, gz: 12, yMm: 0, rot: 20 },
    { player: 1, pose: 'curl', gx: -8, gz: 12, yMm: 0, rot: 20 },
    { player: 2, pose: 'bumper', gx: -3, gz: 12, yMm: 0, rot: 20 },
    { player: 3, pose: 'curl', gx: 11, gz: 12, yMm: 0, rot: 20 },
  ],
};
