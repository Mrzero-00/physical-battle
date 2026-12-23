// 그래픽 기준선 측정 (ART_BASELINE=<커밋> 일 때만 tests/fixtures/art-baseline.json 저장)
import { writeFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { artMetrics, captureCanvas, pageLumaMean } from './helpers/art-metrics';

const COMMIT = process.env.ART_BASELINE;

test('그래픽 기준선 측정', async ({ page }) => {
  test.skip(!COMMIT, 'ART_BASELINE이 없으면 건너뜁니다');
  await page.goto('/');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 10 && window.__THREE_GAME_DIAGNOSTICS__?.simReady === true);
  const titleLumaMean = pageLumaMean(await page.screenshot());
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.phase === 'goal');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.phase === 'build');
  await page.waitForTimeout(1200);
  const metrics = artMetrics(await captureCanvas(page));
  writeFileSync('tests/fixtures/art-baseline.json', `${JSON.stringify({ commit: COMMIT, ...metrics, titleLumaMean }, null, 2)}\n`);
});
