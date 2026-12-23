// M1 플레이 테스트 (2인 실제 입력·모의 패드·세 목표 완주·실패와 수리·리플레이 해시, AC-16~AC-27)
import { expect, test, type Page } from '@playwright/test';
import { GOALS } from '../src/sim/data/goals';
import type { Layout } from '../src/sim/layout';
import { loadRapier } from '../src/sim/rapier';
import { simulate } from '../src/sim/run';
import { M1_SOLUTIONS } from './fixtures/m1-solutions';

const SHOTS = 'artifacts/m1';

type Diag = NonNullable<Window['__THREE_GAME_DIAGNOSTICS__']>;

async function diag(page: Page): Promise<Diag> {
  return page.evaluate(() => {
    const d = window.__THREE_GAME_DIAGNOSTICS__;
    if (!d) throw new Error('no diagnostics');
    return JSON.parse(JSON.stringify(d));
  });
}

async function waitPhase(page: Page, phase: string, timeout = 60_000): Promise<void> {
  await page.waitForFunction((p) => window.__THREE_GAME_DIAGNOSTICS__?.phase === p, phase, { timeout });
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function hold(page: Page, keys: string[], ms: number): Promise<void> {
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(ms);
  for (const k of keys) await page.keyboard.up(k);
}

async function loadLayout(page: Page, layout: Layout): Promise<void> {
  const result = await page.evaluate((l) => window.__THREE_GAME_TEST_HOOKS__?.loadLayout(l), layout);
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
}

function solution(goal: string, minStars = 1): Layout {
  const s = M1_SOLUTIONS.find((x) => x.goal === goal && x.minStars >= minStars) ?? M1_SOLUTIONS.find((x) => x.goal === goal);
  if (!s) throw new Error(goal);
  return s.layout;
}

async function setPad(page: Page, patch: { connected?: boolean; axes?: number[]; a?: boolean }): Promise<void> {
  await page.evaluate((p) => {
    const pad = (window as unknown as { __mockPad: { connected: boolean; axes: number[]; buttons: { pressed: boolean; value: number }[] } }).__mockPad;
    if (p.connected !== undefined) pad.connected = p.connected;
    if (p.axes) pad.axes = p.axes;
    if (p.a !== undefined) pad.buttons[0] = { pressed: p.a, value: p.a ? 1 : 0 };
  }, patch);
}

async function runAndWaitResult(page: Page, key: string | null): Promise<Diag> {
  if (key) await hold(page, [key], 800);
  await waitPhase(page, 'action');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.run?.tick ?? 0) > 20);
  const during = await diag(page);
  expect(during.renderer.calls, 'AC-27 draw calls').toBeLessThanOrEqual(300);
  await waitPhase(page, 'result', 90_000);
  return diag(page);
}

test.setTimeout(300_000);

test('AC-16~AC-27 M1 한 판을 끝까지 진행한다', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const state = { connected: false, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    (window as unknown as { __mockPad: typeof state }).__mockPad = state;
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => (state.connected ? [{ id: 'mock', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: state.axes, buttons: state.buttons }, null, null, null] : [null, null, null, null]),
    });
  });

  await page.goto('/');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 10 && window.__THREE_GAME_DIAGNOSTICS__?.simReady === true);
  await expect(page.locator('#screen-title')).toBeVisible();
  for (const text of ['혼자 하기', '둘이 하기', 'P1 키보드', 'P2 키보드', '패드']) await expect(page.locator('#screen-title')).toContainText(text);
  await shot(page, '01-title');

  await page.keyboard.press('Digit2');
  await waitPhase(page, 'goal');
  const goalCard = page.locator('#screen-goal');
  await expect(goalCard).toContainText(GOALS[0].title);
  await expect(goalCard.locator('.stars li')).toHaveCount(3);
  await expect(goalCard.locator('.chip').first()).toBeVisible();
  await shot(page, '02-goal');

  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  const t0 = (await diag(page)).buildTimeLeft;
  expect(t0).toBeLessThanOrEqual(150);
  await page.waitForTimeout(600);
  expect((await diag(page)).buildTimeLeft).toBeLessThan(t0);
  await expect(page.locator('#hud-build .player-card')).toHaveCount(2);
  await shot(page, '03-build');

  const before = await diag(page);
  await hold(page, ['KeyD', 'ArrowRight'], 350);
  const moved = await diag(page);
  for (const i of [0, 1]) {
    const a = before.players[i].position;
    const b = moved.players[i].position;
    expect(Math.hypot(b.x - a.x, b.z - a.z), `P${i + 1} moved`).toBeGreaterThan(0.3);
  }

  const count0 = moved.placementCount;
  expect(moved.players[0].ghost?.state).toBe('place');
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await diag(page)).placementCount).toBe(count0 + 1);
  expect((await diag(page)).players[1].ghost?.state).toBe('place');
  await page.keyboard.press('Slash');
  await expect.poll(async () => (await diag(page)).placementCount).toBe(count0 + 2);
  await shot(page, '04-placed');
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await diag(page)).placementCount).toBe(count0 + 1);

  const sel = await diag(page);
  await page.keyboard.press('KeyR');
  await page.keyboard.press('Semicolon');
  await page.keyboard.press('KeyE');
  await page.keyboard.press('Comma');
  await expect.poll(async () => (await diag(page)).players[0].rot).toBe((sel.players[0].rot + 1) % 24);
  const sel2 = await diag(page);
  expect(sel2.players[0].selectedPart).not.toBe(sel.players[0].selectedPart);
  expect(sel2.players[1].selectedPart).not.toBe(sel.players[1].selectedPart);
  expect(sel2.players[1].rot).toBe((sel.players[1].rot + 23) % 24);
  await page.keyboard.press('KeyQ');
  await page.keyboard.press('Period');

  await page.keyboard.press('KeyC');
  await expect.poll(async () => (await diag(page)).players[0].frozen).toBe('pillar');
  const frozenAt = (await diag(page)).players[0].position;
  await hold(page, ['KeyW'], 300);
  const still = (await diag(page)).players[0].position;
  expect(still).toEqual(frozenAt);
  expect((await diag(page)).layout.bodies.some((b) => b.player === 0 && b.pose === 'pillar')).toBe(true);
  await page.keyboard.press('Quote');
  await expect.poll(async () => (await diag(page)).players[1].frozen).toBe('pillar');
  await page.keyboard.press('KeyC');
  await expect.poll(async () => (await diag(page)).players[0].frozen).not.toBe('pillar');
  await shot(page, '05-frozen');
  const afterSecond = (await diag(page)).players[0].frozen;
  if (afterSecond === 'slope') {
    await page.keyboard.press('KeyC');
  }
  await expect.poll(async () => (await diag(page)).players[0].frozen).toBe(null);
  for (let i = 0; i < 3 && (await diag(page)).players[1].frozen !== null; i++) {
    await page.keyboard.press('Quote');
    await page.waitForTimeout(80);
  }
  await expect.poll(async () => (await diag(page)).players[1].frozen).toBe(null);

  await hold(page, ['KeyS'], 2500);
  const corner = await diag(page);
  expect(corner.players[0].ghost?.state).toBe('reject');
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(150);
  expect((await diag(page)).placementCount).toBe(corner.placementCount);

  await setPad(page, { connected: true });
  await expect.poll(async () => (await diag(page)).gamepads).toBe(1);
  const padStart = (await diag(page)).players[0].position;
  await setPad(page, { axes: [-1, -1, 0, 0] });
  await page.waitForTimeout(450);
  await setPad(page, { axes: [0, 0, 0, 0] });
  const padEnd = (await diag(page)).players[0].position;
  expect(Math.hypot(padEnd.x - padStart.x, padEnd.z - padStart.z)).toBeGreaterThan(0.3);
  const padGhost = await diag(page);
  expect(padGhost.players[0].ghost?.state).toBe('place');
  await setPad(page, { a: true });
  await page.waitForTimeout(120);
  await setPad(page, { a: false });
  await expect.poll(async () => (await diag(page)).placementCount).toBe(padGhost.placementCount + 1);
  await setPad(page, { connected: false });

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setTimeScale(3));
  await loadLayout(page, solution('candle_out', 3));
  await page.keyboard.down('Space');
  await waitPhase(page, 'action');
  await page.keyboard.up('Space');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.run?.tick ?? 0) > 90);
  await shot(page, '06-action');
  const first = await runAndWaitResult(page, null);
  expect(first.run?.success).toBe(true);
  expect(first.run?.stars ?? 0).toBeGreaterThanOrEqual(1);
  expect(first.run?.stages).toBe(first.run?.chain.length);
  expect(first.slowMoShown).toBe(true);
  await shot(page, '07-result-success');

  await page.keyboard.press('KeyF');
  await waitPhase(page, 'replay');
  expect((await diag(page)).camera.mode).toBe('follow');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.run?.tick ?? 0) > 120);
  await shot(page, '08-replay');
  await waitPhase(page, 'result', 90_000);
  const replay = await diag(page);
  expect(replay.replay.hash).toBe(first.run?.hash);
  expect(replay.replay.matches).toBe(true);
  const R = await loadRapier();
  const node = simulate(R, GOALS[0], solution('candle_out', 3));
  expect(node.hash).toBe(first.run?.hash);

  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Enter');
  await waitPhase(page, 'build');
  await loadLayout(page, solution('wake_grandpa'));
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(1));
  const second = await runAndWaitResult(page, null);
  expect(second.run?.success).toBe(true);
  expect(second.run?.stages).toBe(second.run?.chain.length);

  await page.keyboard.press('Enter');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await diag(page)).placementCount).toBe(1);
  const fail = await runAndWaitResult(page, 'Enter');
  expect(fail.run?.success).toBe(false);
  expect(fail.run?.breakPoint).toBeTruthy();
  await expect(page.locator('#screen-result .chip.broken')).toHaveCount(1);
  await expect(page.locator('.float-label.break')).toBeVisible();
  await shot(page, '10-result-fail');
  const placedBefore = fail.placementCount;
  await page.keyboard.press('Space');
  await waitPhase(page, 'repair');
  const repair = await diag(page);
  expect(repair.buildTimeLeft).toBeLessThanOrEqual(30);
  expect(repair.placementCount).toBe(placedBefore);
  await shot(page, '11-repair');
  await loadLayout(page, solution('tv_on'));
  const third = await runAndWaitResult(page, 'Space');
  expect(third.run?.success).toBe(true);
  expect(third.run?.stars ?? 0).toBeGreaterThanOrEqual(1);

  await page.keyboard.press('Space');
  await waitPhase(page, 'summary');
  const summary = await diag(page);
  expect(summary.session.totalStars).toBeGreaterThanOrEqual(3);
  await expect(page.locator('#screen-summary tbody tr')).toHaveCount(3);
  await shot(page, '09-summary');

  expect(summary.audio.place).toBeGreaterThanOrEqual(1);
  expect(summary.audio.success).toBeGreaterThanOrEqual(1);
  expect(summary.audio.fail).toBeGreaterThanOrEqual(1);
  expect(errors).toEqual([]);
});
