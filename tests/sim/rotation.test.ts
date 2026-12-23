// AC-6 회전표·직렬화 테스트
import { describe, expect, test } from 'vitest';
import { ROT_STEPS, YAW_QUATS } from '../../src/sim/math';
import { M1_SOLUTIONS } from '../fixtures/m1-solutions';

describe('AC-6 회전표·직렬화', () => {
  test('AC-6 YAW_QUATS 24개가 단위 길이이고 기준값과 1e-9 안에서 같다', () => {
    expect(YAW_QUATS).toHaveLength(ROT_STEPS);
    YAW_QUATS.forEach((q, k) => {
      const len = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
      expect(Math.abs(len - 1)).toBeLessThan(1e-9);
      const half = (k * 15 * Math.PI) / 360;
      expect(Math.abs(q.y - Math.sin(half))).toBeLessThan(1e-9);
      expect(Math.abs(q.w - Math.cos(half))).toBeLessThan(1e-9);
      expect(q.x).toBe(0);
      expect(q.z).toBe(0);
    });
  });

  test('AC-6 배치 값은 모두 정수이고 회전은 0~23이다', () => {
    for (const s of M1_SOLUTIONS) {
      const items = [...s.layout.placements, ...s.layout.bodies];
      for (const item of items) {
        for (const v of [item.gx, item.gz, item.yMm, item.rot]) expect(Number.isInteger(v)).toBe(true);
        expect(item.rot).toBeGreaterThanOrEqual(0);
        expect(item.rot).toBeLessThanOrEqual(23);
      }
    }
  });
});
