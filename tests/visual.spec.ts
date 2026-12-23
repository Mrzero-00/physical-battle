// 화면 스모크 테스트 (캔버스가 비지 않았는지)
import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';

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
