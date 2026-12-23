// 브라우저 테스트 도우미 (게임 열기·참가·진단 읽기·단계 대기·키 누르기·배치 불러오기·연속 표본·확대 촬영)
import { expect, type Page } from '@playwright/test';
import type { DeviceId } from '../../src/input/devices';
import type { Layout } from '../../src/sim/layout';
import { setPad, tapPad } from './pads';

export type Diag = NonNullable<Window['__THREE_GAME_DIAGNOSTICS__']>;

export interface RunSample {
  phase: string;
  tick: number;
  success: boolean;
  calls: number;
  moods: string[];
}

const JOIN_KEYS: Partial<Record<DeviceId, string>> = { 'kb-left': 'KeyF', 'kb-right': 'Slash' };
const VIEW = { width: 1280, height: 720 };
const CLOSEUP_SCALE = 2;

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
  await page.waitForFunction((p) => window.__THREE_GAME_DIAGNOSTICS__?.phase === p && window.__THREE_GAME_DIAGNOSTICS__?.resultLock === 0, phase, { timeout });
}

export async function enterBuild(page: Page, mode: 1 | 2): Promise<void> {
  await page.keyboard.press(`Digit${mode}`);
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
}

export async function joinParty(page: Page, devices: DeviceId[]): Promise<void> {
  for (const device of devices) {
    const key = JOIN_KEYS[device];
    if (key) await page.keyboard.press(key);
    else {
      await setPad(page, Number(device.slice(3)), { connected: true });
      await tapPad(page, Number(device.slice(3)), 'a');
    }
    await expect.poll(async () => (await diag(page)).party.at(-1)?.devices, { message: `${device} 참가`, intervals: [30] }).toEqual([device]);
  }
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

export async function settleCamera(page: Page): Promise<Diag> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last: number[] = [];
        const id = window.setInterval(() => {
          const b = window.__THREE_GAME_DIAGNOSTICS__?.camera.roomBounds;
          const edges = b ? [b.minX, b.maxX, b.minY, b.maxY] : [];
          const still = edges.length === 4 && last.length === 4 && edges.every((v, i) => Math.abs(v - last[i]) < 0.2);
          last = edges;
          if (!still) return;
          window.clearInterval(id);
          resolve();
        }, 200);
      }),
  );
  return diag(page);
}

export async function recordRuns(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const log: { phase: string; tick: number; success: boolean; calls: number; moods: string[] }[] = [];
    (window as unknown as { __runLog: typeof log }).__runLog = log;
    window.setInterval(() => {
      const d = window.__THREE_GAME_DIAGNOSTICS__;
      if (!d?.run || !['action', 'replay', 'result'].includes(d.phase)) return;
      log.push({ phase: d.phase, tick: d.run.tick, success: d.run.success, calls: d.renderer.calls, moods: d.art.characters.filter((c) => c.visible).map((c) => c.mood) });
    }, 50);
  });
}

export async function runLog(page: Page): Promise<RunSample[]> {
  return page.evaluate(() => (window as unknown as { __runLog: RunSample[] }).__runLog);
}

async function resizeView(page: Page, scale: number): Promise<void> {
  await page.setViewportSize({ width: VIEW.width * scale, height: VIEW.height * scale });
  await page.waitForFunction((w) => window.__THREE_GAME_DIAGNOSTICS__?.canvas.clientWidth === w, VIEW.width * scale);
}

export async function closeup(page: Page, path: string, players: number[], width: number, height: number): Promise<void> {
  await resizeView(page, CLOSEUP_SCALE);
  await page.waitForTimeout(500);
  const heads = (await diag(page)).art.characters.filter((_, i) => players.includes(i)).map((c) => c.head);
  const points = heads.filter((h) => h !== null);
  expect(points.length, `${path} 머리 위치`).toBe(players.length);
  const center = (pick: (p: { x: number; y: number }) => number) => points.reduce((sum, p) => sum + pick(p), 0) / points.length;
  const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)));
  const x = clamp(center((p) => p.x) - width / 2, VIEW.width * CLOSEUP_SCALE - width);
  const y = clamp(center((p) => p.y) - height * 0.4, VIEW.height * CLOSEUP_SCALE - height);
  await page.screenshot({ path, clip: { x, y, width, height } });
  await resizeView(page, 1);
}
