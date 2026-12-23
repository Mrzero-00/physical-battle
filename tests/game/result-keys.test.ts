// 결과 화면 입력 규칙 검사 (IV-10: 잠금, 바로 누르기, 길게 눌러 건너뛰기)
import { describe, expect, test } from 'vitest';
import { HOLD_TO_SKIP, RESULT_LOCK, ResultKeys } from '../../src/game/resultKeys';

const DT = 1 / 60;
const NONE = { runPressed: false, action: false, freeze: false, cycleHeld: false };
const press = (keys: Partial<typeof NONE>) => ({ ...NONE, ...keys });

function opened() {
  const calls = { ignored: 0 };
  const keys = new ResultKeys(() => {
    calls.ignored += 1;
  });
  keys.open();
  return { keys, calls };
}

function unlock(keys: ResultKeys) {
  while (keys.lock > 0) keys.update(DT, [NONE], true);
}

describe('IV-10 결과 화면 입력', () => {
  test('0.5초 동안은 무엇을 눌러도 아무 일이 없고, 풀릴 때 한 번 누르고 있던 키를 무시하게 한다', () => {
    const { keys, calls } = opened();
    const all = press({ runPressed: true, action: true, cycleHeld: true });
    let frames = 0;
    while (keys.lock > 0) {
      expect(keys.update(DT, [all, all], true)).toBeNull();
      expect(keys.gauge).toBe(0);
      frames += 1;
    }
    expect(frames * DT).toBeGreaterThanOrEqual(RESULT_LOCK - 1e-9);
    expect(frames * DT).toBeLessThan(RESULT_LOCK + 2 * DT);
    expect(calls.ignored).toBe(1);
    keys.update(DT, [NONE], true);
    expect(calls.ignored).toBe(1);
  });

  test('풀린 뒤에는 계속과 리플레이가 누르면 바로 된다', () => {
    const { keys } = opened();
    unlock(keys);
    expect(keys.update(DT, [NONE, press({ runPressed: true })], true)).toBe('continue');
    expect(keys.update(DT, [press({ action: true }), NONE], false)).toBe('replay');
    expect(keys.update(DT, [press({ action: true, runPressed: true })], true)).toBe('continue');
  });

  test('건너뛰기는 한 사람이 0.6초 눌러야 하고, 떼면 처음부터 다시 센다', () => {
    const { keys } = opened();
    unlock(keys);
    const hold = press({ cycleHeld: true });
    const half = Math.round(HOLD_TO_SKIP / DT / 2) + 2;
    for (let i = 0; i < half; i++) expect(keys.update(DT, [hold, NONE], true)).toBeNull();
    expect(keys.gauge).toBeGreaterThan(0.5);
    for (let i = 0; i < half; i++) expect(keys.update(DT, [NONE, hold], true), '두 사람이 나눠 누름').toBeNull();
    keys.update(DT, [NONE, NONE], true);
    expect(keys.gauge).toBe(0);
    let frames = 0;
    let action = null;
    while (!action && frames < 100) {
      action = keys.update(DT, [NONE, hold], true);
      frames += 1;
    }
    expect(action).toBe('skip');
    expect(frames * DT).toBeGreaterThanOrEqual(HOLD_TO_SKIP - 1e-9);
    expect(frames * DT).toBeLessThan(HOLD_TO_SKIP + 2 * DT);
  });

  test('성공한 결과에서는 길게 눌러도 건너뛰지 않고, 다시 열면 잠금과 게이지가 처음으로 돌아간다', () => {
    const { keys } = opened();
    unlock(keys);
    const hold = press({ cycleHeld: true });
    for (let i = 0; i < 100; i++) expect(keys.update(DT, [hold], false)).toBeNull();
    expect(keys.gauge).toBe(0);
    for (let i = 0; i < 20; i++) keys.update(DT, [hold], true);
    expect(keys.gauge).toBeGreaterThan(0);
    keys.open();
    expect([keys.lock, keys.gauge]).toEqual([RESULT_LOCK, 0]);
  });

  test('CL-4 클립은 풀린 뒤에 몸 굳히기 키로 바로 되고, 같이 누르면 계속, 리플레이, 클립, 건너뛰기 순서다', () => {
    const { keys } = opened();
    const clip = press({ freeze: true });
    while (keys.lock > 0) expect(keys.update(DT, [clip], true)).toBeNull();
    expect(keys.update(DT, [NONE, clip], true)).toBe('clip');
    expect(keys.update(DT, [clip], false), '성공한 결과에서도 됨').toBe('clip');
    expect(keys.update(DT, [press({ freeze: true, action: true })], true)).toBe('replay');
    expect(keys.update(DT, [press({ freeze: true, runPressed: true })], true)).toBe('continue');
    const hold = press({ cycleHeld: true });
    for (let i = 0; i < Math.round(HOLD_TO_SKIP / DT) - 2; i++) expect(keys.update(DT, [hold], true)).toBeNull();
    for (let i = 0; i < 4; i++) expect(keys.update(DT, [press({ cycleHeld: true, freeze: true })], true)).toBe('clip');
  });
});
