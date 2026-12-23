// AC-8 배치 검증·고스트 높이·집기 테스트
import { describe, expect, test } from 'vitest';
import { addPlacement, budgetLeft, checkPlacement, emptyLayout, removePlacement, resolveAction } from '../../src/sim/layout';
import { goal } from './helpers';

describe('AC-8 배치', () => {
  test('AC-8 겹침·방 밖·높이 초과·예산 0은 거부된다', () => {
    const g = goal('wake_grandpa');
    const layout = emptyLayout();
    const ramp = checkPlacement('ramp', 0, 8, 0, g, layout);
    expect(ramp.ok).toBe(true);
    addPlacement(layout, 'ramp', 0, 8, 0, 0);
    expect(checkPlacement('domino_set', 0, 8, 0, g, layout).problem).toBe('part');
    expect(checkPlacement('ramp', 20, 8, 0, g, layout).problem).toBe('bounds');
    const onShelf = checkPlacement('book', -19, -8, 0, g, layout);
    expect(onShelf.ok).toBe(true);
    expect(Math.round(onShelf.y * 1000)).toBe(2000);
    addPlacement(layout, 'book', -19, -8, 2000, 0);
    expect(checkPlacement('book', -19, -8, 0, g, layout).problem).toBe('height');
    addPlacement(layout, 'squeaky_duck', 4, 12, 0, 0);
    addPlacement(layout, 'squeaky_duck', 8, 12, 0, 0);
    expect(budgetLeft(g, layout, 'squeaky_duck')).toBe(0);
    expect(checkPlacement('squeaky_duck', 12, 12, 0, g, layout).problem).toBe('budget');
  });

  test('AC-8 고스트 높이는 가장 높은 지지 면이다 (커피 테이블 500, 그 위 책 580)', () => {
    const g = goal('candle_out');
    const layout = emptyLayout();
    const first = checkPlacement('book', 0, -1, 0, g, layout);
    expect(Math.round(first.y * 1000)).toBe(500);
    addPlacement(layout, 'book', 0, -1, 500, 0);
    const second = checkPlacement('book', 0, -1, 0, g, layout);
    expect(Math.round(second.y * 1000)).toBe(580);
  });

  test('AC-8 집기는 맨 위 부품을 예산으로 되돌린다', () => {
    const g = goal('candle_out');
    const layout = emptyLayout();
    addPlacement(layout, 'book', 0, -1, 500, 0);
    addPlacement(layout, 'book', 0, -1, 580, 0);
    addPlacement(layout, 'book', 8, 8, 0, 0);
    addPlacement(layout, 'book', 12, 8, 0, 0);
    expect(budgetLeft(g, layout, 'book')).toBe(0);
    const action = resolveAction(g, layout, 'book', 0, -1, 0);
    expect(action.type).toBe('pick');
    if (action.type !== 'pick') return;
    expect(action.placement.yMm).toBe(580);
    removePlacement(layout, action.placement.id);
    expect(budgetLeft(g, layout, 'book')).toBe(1);
    addPlacement(layout, 'ramp', -8, 8, 0, 0);
    const overlap = resolveAction(g, layout, 'domino_set', -8, 8, 0);
    expect(overlap.type).toBe('pick');
    const free = resolveAction(g, layout, 'domino_set', 0, 10, 0);
    expect(free.type).toBe('place');
  });
});
