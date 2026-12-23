// 그래픽 지표 계산 (캔버스 캡처 → 휘도·채도·선명 픽셀 비율)
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';

export interface ArtMetrics {
  canvasLumaMean: number;
  canvasLumaP5: number;
  roomLumaMean: number;
  roomSatMean: number;
  roomVividShare: number;
}

const ROOM_TOLERANCE = 6;

function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function backgroundColor(png: PNG): [number, number, number] {
  const counts = new Map<number, number>();
  for (let i = 0; i < png.data.length; i += 4) {
    const key = (png.data[i] << 16) | (png.data[i + 1] << 8) | png.data[i + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = 0;
  let bestCount = -1;
  for (const [key, count] of counts) if (count > bestCount) [best, bestCount] = [key, count];
  return [(best >> 16) & 255, (best >> 8) & 255, best & 255];
}

export function artMetrics(buffer: Buffer): ArtMetrics {
  const png = PNG.sync.read(buffer);
  const [br, bg, bb] = backgroundColor(png);
  const lumas: number[] = [];
  let lumaSum = 0;
  let roomCount = 0;
  let roomLuma = 0;
  let roomSat = 0;
  let vivid = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const r = png.data[i];
    const g = png.data[i + 1];
    const b = png.data[i + 2];
    const y = luma(r, g, b);
    lumas.push(y);
    lumaSum += y;
    if (Math.abs(r - br) <= ROOM_TOLERANCE && Math.abs(g - bg) <= ROOM_TOLERANCE && Math.abs(b - bb) <= ROOM_TOLERANCE) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const s = max === 0 ? 0 : (max - min) / max;
    roomCount += 1;
    roomLuma += y;
    roomSat += s;
    if (s >= 0.45 && max / 255 >= 0.6) vivid += 1;
  }
  lumas.sort((a, b) => a - b);
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return {
    canvasLumaMean: round(lumaSum / lumas.length),
    canvasLumaP5: round(lumas[Math.floor(lumas.length * 0.05)]),
    roomLumaMean: round(roomCount ? roomLuma / roomCount : 0),
    roomSatMean: round(roomCount ? roomSat / roomCount : 0),
    roomVividShare: round(roomCount ? vivid / roomCount : 0),
  };
}

export function pageLumaMean(buffer: Buffer): number {
  const png = PNG.sync.read(buffer);
  let sum = 0;
  for (let i = 0; i < png.data.length; i += 4) sum += luma(png.data[i], png.data[i + 1], png.data[i + 2]);
  return Math.round((sum / (png.data.length / 4)) * 1000) / 1000;
}

export async function captureCanvas(page: Page): Promise<Buffer> {
  await page.evaluate(() => {
    window.__THREE_GAME_TEST_HOOKS__?.setReducedMotion(true);
    window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(true);
  });
  await page.addStyleTag({ content: '#app > :not(canvas) { visibility: hidden !important }' });
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  return page.locator('#game-canvas').screenshot();
}
