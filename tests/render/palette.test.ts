// AP-6 팔레트 조건 테스트 (채도·명도·색상각·색 거리)
import { describe, expect, test } from 'vitest';
import { FACE_COLORS, FURNITURE_COLORS, PART_COLORS, PLAYER_COLORS, SCENE_COLORS, STATUS_COLORS } from '../../src/render/palette';

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function sat(c: Rgb): number {
  const max = Math.max(...c);
  return max === 0 ? 0 : (max - Math.min(...c)) / max;
}

function val(c: Rgb): number {
  return Math.max(...c) / 255;
}

function hue(c: Rgb): number {
  const [r, g, b] = c.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function dist(a: Rgb, b: Rgb): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

const floor = rgb(SCENE_COLORS.floor);
const parts = Object.entries(PART_COLORS).map(([k, t]) => [k, rgb(t.main)] as const);
const furniture = Object.entries(FURNITURE_COLORS).map(([k, t]) => [k, rgb(t.main)] as const);
const players = PLAYER_COLORS.map(rgb);
const yellow = rgb(STATUS_COLORS.pick);
const red = rgb(STATUS_COLORS.reject);

describe('AP-6 팔레트', () => {
  test('AP-6 배경·바닥·벽은 밝은 파스텔이다', () => {
    for (const hex of [SCENE_COLORS.background, SCENE_COLORS.floor, SCENE_COLORS.wallBack, SCENE_COLORS.wallLeft]) {
      expect(val(rgb(hex)), hex).toBeGreaterThanOrEqual(0.85);
      expect(sat(rgb(hex)), hex).toBeLessThanOrEqual(0.45);
    }
    expect(sat(rgb(SCENE_COLORS.rug))).toBeGreaterThanOrEqual(0.45);
    expect(val(rgb(SCENE_COLORS.rug))).toBeGreaterThanOrEqual(0.75);
  });

  test('AP-6 부품 12색은 선명하고 서로·바닥·플레이어·상태색과 구분된다', () => {
    expect(parts).toHaveLength(12);
    for (const [k, c] of parts) {
      expect(sat(c), k).toBeGreaterThanOrEqual(0.45);
      expect(val(c), k).toBeGreaterThanOrEqual(0.75);
      expect(dist(c, floor), `${k}-floor`).toBeGreaterThanOrEqual(80);
      for (const p of players) expect(dist(c, p), `${k}-player`).toBeGreaterThanOrEqual(50);
      for (const s of [yellow, red]) expect(dist(c, s), `${k}-status`).toBeGreaterThanOrEqual(60);
    }
    for (let i = 0; i < parts.length; i++)
      for (let j = i + 1; j < parts.length; j++) expect(dist(parts[i][1], parts[j][1]), `${parts[i][0]}-${parts[j][0]}`).toBeGreaterThanOrEqual(60);
  });

  test('AP-6 가구 6그룹은 선명하고 서로·바닥과 구분된다', () => {
    expect(furniture).toHaveLength(6);
    for (const [k, c] of furniture) {
      expect(sat(c), k).toBeGreaterThanOrEqual(0.3);
      expect(val(c), k).toBeGreaterThanOrEqual(0.7);
      expect(dist(c, floor), `${k}-floor`).toBeGreaterThanOrEqual(50);
    }
    for (let i = 0; i < furniture.length; i++)
      for (let j = i + 1; j < furniture.length; j++) expect(dist(furniture[i][1], furniture[j][1]), `${furniture[i][0]}-${furniture[j][0]}`).toBeGreaterThanOrEqual(50);
  });

  test('AP-6 플레이어·상태·볼터치 색 조건', () => {
    expect(hue(players[0])).toBeGreaterThanOrEqual(5);
    expect(hue(players[0])).toBeLessThanOrEqual(30);
    expect(hue(players[1])).toBeGreaterThanOrEqual(160);
    expect(hue(players[1])).toBeLessThanOrEqual(190);
    expect(hue(players[2])).toBeGreaterThanOrEqual(270);
    expect(hue(players[2])).toBeLessThanOrEqual(290);
    expect(hue(players[3])).toBeGreaterThanOrEqual(95);
    expect(hue(players[3])).toBeLessThanOrEqual(115);
    players.forEach((p, i) => {
      expect(sat(p)).toBeGreaterThanOrEqual(0.68);
      expect(val(p)).toBeGreaterThanOrEqual(0.85);
      for (const s of [yellow, red]) expect(dist(p, s), `PT-8 P${i + 1}-상태색`).toBeGreaterThanOrEqual(70);
      players.slice(i + 1).forEach((q, j) => expect(dist(p, q), `PT-8 P${i + 1}-P${i + j + 2}`).toBeGreaterThanOrEqual(150));
    });
    const cheek = rgb(FACE_COLORS.cheek);
    const h = hue(cheek);
    expect(h >= 330 || h <= 15).toBe(true);
    expect(sat(cheek)).toBeGreaterThanOrEqual(0.25);
  });
});
