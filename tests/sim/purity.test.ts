// AC-5·AC-7 시뮬레이션 순수성·데이터 정의 테스트
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { GOALS } from '../../src/sim/data/goals';
import { PART_ORDER, PARTS } from '../../src/sim/data/parts';
import { FURNITURE, FURNITURE_GROUPS } from '../../src/sim/data/room';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

function matches(files: string[], pattern: RegExp): string[] {
  return files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .map((line, i) => ({ line, at: `${file}:${i + 1}` }))
      .filter(({ line }) => pattern.test(line))
      .map(({ at, line }) => `${at} ${line.trim()}`),
  );
}

const FORBIDDEN = /from ['"]three|document\.|window\.|Math\.random|Date\.now|performance\.now|Math\.(sin|cos|tan|atan2|exp|pow|log|hypot)\(|\*\*/;
const ID_BRANCH =
  /(===|!==|case) *['"](bowling_ball|ping_pong_ball|domino_set|ramp|plank|book|seesaw|spring_pad|fan|toy_car|squeaky_duck|cat|candle_out|wake_grandpa|tv_on)['"]/;
const PART_IDS = ['bowling_ball', 'ping_pong_ball', 'domino_set', 'ramp', 'plank', 'book', 'seesaw', 'spring_pad', 'fan', 'toy_car', 'squeaky_duck', 'cat'];

describe('AC-5 시뮬레이션 순수성', () => {
  test('AC-5 src/sim은 three·DOM·비결정 API를 쓰지 않는다', () => {
    expect(matches(walk('src/sim'), FORBIDDEN)).toEqual([]);
  });
});

describe('AC-7 데이터 정의', () => {
  test('AC-7 코드는 부품·목표 id 문자열로 분기하지 않는다', () => {
    expect(matches(walk('src'), ID_BRANCH)).toEqual([]);
  });

  test('AC-7 부품 12종, 가구 6그룹, 목표 3개가 데이터로 있다', () => {
    expect(PART_ORDER).toEqual(PART_IDS);
    expect(Object.keys(PARTS).sort()).toEqual([...PART_IDS].sort());
    expect(FURNITURE_GROUPS.map((g) => g.group)).toEqual(['bookshelf', 'sofa', 'coffee_table', 'side_table', 'armchair', 'tv_stand']);
    expect(new Set(FURNITURE.map((f) => f.group)).size).toBe(6);
    expect(GOALS.map((g) => g.id)).toEqual(['candle_out', 'wake_grandpa', 'tv_on']);
    for (const g of GOALS) {
      expect(PARTS[g.starter.kind]).toBeTruthy();
      expect(g.target).toBeTruthy();
      expect(Object.keys(g.budget).length).toBeGreaterThan(0);
      expect(g.stepTarget).toBeGreaterThan(0);
      expect(g.bonus.label.length).toBeGreaterThan(0);
    }
  });
});
