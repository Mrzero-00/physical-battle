// 브라우저 테스트 도우미 (게임 열기·진단 읽기·단계 대기·키 누르기·배치 불러오기·연속 표본)
import { expect, type Page } from '@playwright/test';
import type { Layout } from '../../src/sim/layout';

export type Diag = NonNullable<Window['__THREE_GAME_DIAGNOSTICS__']>;

export interface Clip {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export async function openGame(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 10 && window.__THREE_GAME_DIAGNOSTICS__?.simReady === true);
}

export async function diag(page: Page): Promise<Diag> {
  return page.evaluate(() => {
    const d = window.__THREE_GAME_DIAGNOSTICS__;
    if (!d) throw new Error('no diagnostics');
    return JSON.parse(JSON.stringify(d));
  });
}

export async function waitPhase(page: Page, phase: string, timeout = 60_000): Promise<void> {
  await page.waitForFunction((p) => window.__THREE_GAME_DIAGNOSTICS__?.phase === p, phase, { timeout });
}

export async function enterBuild(page: Page, mode: 1 | 2): Promise<void> {
  await page.keyboard.press(`Digit${mode}`);
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
}

export async function hold(page: Page, keys: string[], ms: number): Promise<void> {
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(ms);
  for (const k of keys) await page.keyboard.up(k);
}

export async function loadLayout(page: Page, layout: Layout): Promise<void> {
  const result = await page.evaluate((l) => window.__THREE_GAME_TEST_HOOKS__?.loadLayout(l), layout);
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
}

export async function sampleDiag(page: Page, ms: number, step: number): Promise<{ t: number; d: Diag }[]> {
  return page.evaluate(
    ({ ms, step }) =>
      new Promise<{ t: number; d: Diag }[]>((resolve) => {
        const out: { t: number; d: Diag }[] = [];
        const start = performance.now();
        const id = window.setInterval(() => {
          const t = performance.now() - start;
          const d = window.__THREE_GAME_DIAGNOSTICS__;
          if (d) out.push({ t, d: JSON.parse(JSON.stringify(d)) });
          if (t < ms) return;
          window.clearInterval(id);
          resolve(out);
        }, step);
      }),
    { ms, step },
  );
}

export function clipAround(points: { x: number; y: number }[], width: number, height: number): Clip {
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length;
  const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)));
  return { x: clamp(cx - width / 2, 1280 - width), y: clamp(cy - height * 0.35, 720 - height), width, height };
}
