// 화면 테스트 (캔버스가 비지 않았는지, 그래픽 지표·팔레트 연결·줄인 움직임·그리기 예산)
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';
import { CLIP_COLORS, PLAYER_COLORS, SCENE_COLORS, STATUS_COLORS } from '../src/render/palette';
import baseline from './fixtures/art-baseline.json' with { type: 'json' };
import { FOUR_SPECTATORS } from './fixtures/party-layouts';
import { artMetrics, captureCanvas, pageLumaMean } from './helpers/art-metrics';
import { collectErrors, diag, enterBuild, joinParty, loadLayout, openGame, sampleDiag, waitPhase } from './helpers/game';
import { installPads } from './helpers/pads';
import { colorHex, cssColor } from './helpers/ui-contrast';

type CanvasSample = {
  ok: boolean;
  reason: string;
  variance?: number;
  colorBuckets?: number;
};

async function sampleCanvas(page: import('@playwright/test').Page): Promise<CanvasSample> {
  const canvas = page.locator('#game-canvas');
  const box = await canvas.boundingBox();
  if (!box || box.width < 32 || box.height < 32) {
    return { ok: false, reason: 'canvas-too-small' };
  }

  const buffer = await canvas.screenshot();
  const png = PNG.sync.read(buffer);
  let min = 255;
  let max = 0;
  let alphaPixels = 0;
  const buckets = new Set<string>();
  const stride = Math.max(1, Math.floor((png.width * png.height) / 4096));

  for (let pixel = 0; pixel < png.width * png.height; pixel += stride) {
    const offset = pixel * 4;
    const r = png.data[offset];
    const g = png.data[offset + 1];
    const b = png.data[offset + 2];
    const a = png.data[offset + 3];
    min = Math.min(min, r, g, b);
    max = Math.max(max, r, g, b);
    if (a > 0) alphaPixels += 1;
    buckets.add(`${r >> 4},${g >> 4},${b >> 4},${a >> 6}`);
  }

  const variance = max - min;
  return {
    ok: alphaPixels > 256 && (variance > 8 || buckets.size > 3),
    reason: 'sampled',
    variance,
    colorBuckets: buckets.size,
  };
}

test('AC-3 시작 화면에서 빌드까지 가고 W로 P1이 화면 위쪽으로 움직인다', async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#game-canvas')).toBeVisible();
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 10 && window.__THREE_GAME_DIAGNOSTICS__?.simReady === true);

  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.phase === 'goal');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.phase), '1인 모드는 P2 키를 무시한다').toBe('goal');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.phase === 'build');
  await page.waitForTimeout(1200);
  const view = await page.evaluate(() => ({ b: window.__THREE_GAME_DIAGNOSTICS__?.camera.roomBounds, w: window.innerWidth, h: window.innerHeight }));
  expect(view.b, 'AC-18 방 전체가 화면 안에 들어온다').toBeTruthy();
  if (view.b) {
    expect(view.b.minX).toBeGreaterThanOrEqual(0);
    expect(view.b.minY).toBeGreaterThanOrEqual(0);
    expect(view.b.maxX).toBeLessThanOrEqual(view.w);
    expect(view.b.maxY).toBeLessThanOrEqual(view.h);
  }

  const sample = await sampleCanvas(page);
  expect(sample, JSON.stringify(sample)).toMatchObject({ ok: true });

  const before = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.player.position ?? { x: 0, y: 0, z: 0 });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(450);
  await page.keyboard.up('KeyW');

  await expect
    .poll(async () => {
      const after = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.player.position ?? { x: 0, y: 0, z: 0 });
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      return dz < 0 && dx < 0 ? Math.hypot(dx, dz) : 0;
    })
    .toBeGreaterThan(0.3);

  const screenshot = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-game`, {
    body: screenshot,
    contentType: 'image/png',
  });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('AP-4·AP-5·AP-15 화면이 밝고 선명하고, 화면 색이 팔레트와 같다', async ({ page }) => {
  const errors = collectErrors(page);
  await openGame(page);
  const titleLumaMean = pageLumaMean(await page.screenshot({ fullPage: true }));
  expect(await cssColor(page, '--bg'), 'AP-5 --bg').toBe(SCENE_COLORS.background);
  for (const [i, color] of PLAYER_COLORS.entries()) expect(await cssColor(page, `--p${i + 1}`), `AP-5·PT-8 --p${i + 1}`).toBe(color);
  expect(await cssColor(page, '--glow'), '+1 팝업 색').toBe(STATUS_COLORS.glow);
  for (const name of ['ink', 'muted', 'ok', 'danger', 'gold'] as const) expect(await cssColor(page, `--${name}`), `CL-13 클립의 ${name}`).toBe(CLIP_COLORS[name]);
  await page.locator('.big-stars').evaluate((node) => node.insertAdjacentHTML('beforeend', '<span class="off"></span>'));
  for (const [selector, color] of [['.help-line', CLIP_COLORS.help], ['.float-label.zzz', CLIP_COLORS.sleep], ['.big-stars .off', CLIP_COLORS.noStar]]) expect(await colorHex(page, selector), `CL-13 ${selector}`).toBe(color);
  expect(await page.locator('meta[name="theme-color"]').getAttribute('content'), 'AP-15 theme-color').toBe(SCENE_COLORS.background);
  await enterBuild(page, 1);
  await page.waitForTimeout(1200);
  const art = (await diag(page)).art;
  expect(art.background, 'AP-5 배경').toBe(SCENE_COLORS.background);
  expect(art.characters.map((c) => c.visible), 'AP-10 1인 모드는 P2를 숨긴다').toEqual([true, false, false, false]);
  await expect(page.locator('.name-tag:not([hidden])'), 'PT-15 1인 빌드에는 이름표가 없음').toHaveCount(0);
  const image = await captureCanvas(page);
  mkdirSync('artifacts/art', { recursive: true });
  writeFileSync('artifacts/art/canvas-build.png', image);
  const metrics = { ...artMetrics(image), titleLumaMean };
  console.log(`ART_METRICS ${JSON.stringify(metrics)}`);
  expect(metrics.canvasLumaMean, 'AP-4').toBeGreaterThanOrEqual(170);
  expect(metrics.canvasLumaP5, 'AP-4').toBeGreaterThanOrEqual(80);
  expect(metrics.roomSatMean, 'AP-4').toBeGreaterThanOrEqual(baseline.roomSatMean + 0.08);
  expect(metrics.roomVividShare, 'AP-4').toBeGreaterThanOrEqual(baseline.roomVividShare + 0.1);
  expect(metrics.roomLumaMean, 'AP-4').toBeGreaterThanOrEqual(baseline.roomLumaMean - 5);
  expect(metrics.titleLumaMean, 'AP-15').toBeGreaterThanOrEqual(180);
  expect(errors).toEqual([]);
});

test('AP-10·AP-13 줄인 움직임이면 걸어도 튀거나 깜빡이지 않고 입자도 없다', async ({ page }) => {
  const errors = collectErrors(page);
  await openGame(page);
  await enterBuild(page, 1);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setReducedMotion(true));
  await page.keyboard.down('KeyD');
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.art.characters[0].mood === 'walk', undefined, { timeout: 500 });
  const samples = await sampleDiag(page, 1000, 50);
  await page.keyboard.up('KeyD');
  const p1 = samples.map((s) => s.d.art.characters[0]);
  expect(p1.length).toBeGreaterThan(10);
  expect(new Set(p1.map((c) => c.mood))).toEqual(new Set(['walk']));
  expect(new Set(p1.map((c) => c.squash))).toEqual(new Set([1]));
  expect(new Set(p1.map((c) => c.lift))).toEqual(new Set([0]));
  expect(p1[p1.length - 1].blinks).toBe(p1[0].blinks);
  expect(Math.max(...samples.map((s) => s.d.art.fx.active))).toBe(0);
  expect(errors).toEqual([]);
});

test('AP-14·PT-17 부품을 다 쓰고 네 명이 구경하는 작동도 그리기 예산 안이다', async ({ page }) => {
  const errors = collectErrors(page);
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left', 'kb-right', 'pad1', 'pad3']);
  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  await loadLayout(page, FOUR_SPECTATORS);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0));
  await waitPhase(page, 'action');
  const samples = await sampleDiag(page, 1500, 100);
  const calls = Math.max(...samples.map((s) => s.d.renderer.calls));
  const triangles = Math.max(...samples.map((s) => s.d.renderer.triangles));
  console.log(`ART_STRESS calls=${calls} triangles=${triangles}`);
  expect(samples[samples.length - 1].d.placementCount).toBe(15);
  expect(samples[0].d.art.characters.map((c) => c.visible), 'PT-17 네 명이 구경').toEqual([true, true, true, true]);
  expect(calls).toBeGreaterThan(0);
  expect(calls).toBeLessThanOrEqual(280);
  expect(triangles).toBeLessThanOrEqual(750_000);
  expect(errors).toEqual([]);
});

test('AP-14 이동하며 놓기·집기를 반복해도 지오메트리가 쌓이지 않는다', async ({ page }) => {
  const errors = collectErrors(page);
  await openGame(page);
  await enterBuild(page, 1);
  const count = async () => (await diag(page)).placementCount;
  const placeAndPick = async () => {
    await page.keyboard.press('KeyF');
    await expect.poll(count, { intervals: [30] }).toBe(1);
    await page.keyboard.press('KeyF');
    await expect.poll(count, { intervals: [30] }).toBe(0);
  };
  await placeAndPick();
  const before = (await diag(page)).renderer.geometries;
  for (let i = 0; i < 10; i++) {
    await page.keyboard.down(i % 2 ? 'KeyA' : 'KeyD');
    await page.waitForTimeout(90);
    await page.keyboard.up(i % 2 ? 'KeyA' : 'KeyD');
    await placeAndPick();
  }
  const after = (await diag(page)).renderer.geometries;
  console.log(`ART_GEOMETRIES before=${before} after=${after}`);
  expect(after - before).toBeLessThanOrEqual(3);
  expect(errors).toEqual([]);
});
