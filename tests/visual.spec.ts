// 화면 테스트 (캔버스가 비지 않았는지, 그래픽 지표·팔레트 연결·줄인 움직임·그리기 예산·방 바꾸기)
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';
import { CLIP_COLORS, PLAYER_COLORS, SCENE_COLORS, STATUS_COLORS } from '../src/render/palette';
import baseline from './fixtures/art-baseline.json' with { type: 'json' };
import { FOUR_SPECTATORS, FOUR_STUCK } from './fixtures/party-layouts';
import { artMetrics, captureCanvas, pageLumaMean } from './helpers/art-metrics';
import { collectErrors, diag, enterBuild, hold, joinParty, loadLayout, openGame, sampleDiag, settleCamera, waitPhase } from './helpers/game';
import { installPads } from './helpers/pads';
import { BELL_ROOM, TINY_ROOM } from './helpers/tiny-room';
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

const CROWDS = [
  { name: 'AP-14·PT-17 부품을 다 쓰고 네 명이 구경하는', layout: FOUR_SPECTATORS, walking: true },
  { name: 'PO-14 부품을 다 쓰고 배치기 둘과 공 둘로 굳은', layout: FOUR_STUCK, walking: false },
];
for (const { name, layout, walking } of CROWDS) test(`${name} 작동도 그리기 예산 안이다`, async ({ page }) => {
  const errors = collectErrors(page);
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left', 'kb-right', 'pad1', 'pad3']);
  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  await loadLayout(page, layout);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0));
  await waitPhase(page, 'action');
  const samples = await sampleDiag(page, 1500, 100);
  const calls = Math.max(...samples.map((s) => s.d.renderer.calls));
  const triangles = Math.max(...samples.map((s) => s.d.renderer.triangles));
  console.log(`ART_STRESS calls=${calls} triangles=${triangles}`);
  expect(samples[samples.length - 1].d.placementCount).toBe(15);
  expect(samples[0].d.art.characters.map((c) => [c.visible, c.frozen]), '네 명이 모두 화면에 있음').toEqual(Array(4).fill([walking, !walking]));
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

const TINY = '/tests/helpers/tiny-room.ts';
const BALL = { kind: 'bowling_ball', position: { x: 0.25, y: 0, z: 1 }, rot: 0, velocity: { x: -4, y: 0, z: 0 } };

test('RD-10·RD-11 방을 바꾸면 그 방의 소품이 처음 모습으로 서고, 오가도 쌓이지 않는다', async ({ page }) => {
  const errors = collectErrors(page);
  await page.route('**/stage.html', (route) => route.fulfill({ contentType: 'text/html', body: '<body style="margin:0"><canvas style="display:block;width:1280px;height:720px"></canvas></body>' }));
  await page.goto('/stage.html');
  const seen = await page.evaluate(
    async ({ paths, starter }) => {
      const [{ Stage }, { GOALS }, { BELL_ROOM: bellRoom, tinyGoal }] = await Promise.all(paths.map((path) => import(path)));
      const stage = new Stage(document.querySelector('canvas'), GOALS[0].room);
      stage.setCameraMode('overview');
      const [tiny, bell] = [tinyGoal('lamp', starter), tinyGoal('bell', starter, bellRoom)];
      const all = (goal: typeof tiny, on: boolean) => Object.fromEntries(Object.keys(goal.room.props).map((key) => [key, on]));
      const look = () => ({ props: stage.artState().props, particles: stage.artState().fx.active });
      const candle = () => stage.view.nodes.candle.root.position.toArray();
      const flames = () => {
        const found: string[] = [];
        stage.scene.traverse((o: { name: string; uuid: string }) => o.name === 'flame' && found.push(o.uuid));
        return found;
      };
      stage.setGoal(GOALS[0]);
      stage.setProps(all(GOALS[0], true));
      stage.celebrate({ x: 0, y: 1, z: 0 });
      const before = look();
      stage.setGoal(tiny);
      stage.settleCamera();
      const entered = look();
      stage.setGoal(tinyGoal('guard', starter));
      const marked = stage.glowRings[1].position.toArray();
      stage.setGoal(tiny);
      stage.update(1 / 60);
      const hop = stage.view.nodes.grandpa.body.position.y;
      const lamp = [candle()];
      stage.view.nodes.candle.root.position.set(0, 0, 0);
      stage.stopRun();
      lamp.push(candle());
      const bounds = stage.roomBounds();
      const { minX, maxX, minZ, maxZ, wallHeight } = tiny.room;
      const at = (x: number, y: number, z: number) => stage.project({ x, y, z });
      const corners = { top: at(minX - 0.15, wallHeight, minZ - 0.15), low: at(maxX, -0.2, maxZ), left: at(minX, -0.2, maxZ), right: at(maxX, -0.2, minZ) };
      const floor = stage.floorEdge();
      const points = Object.entries<{ view: object[] }>(tiny.room.props).map(([key, { view }]) => [stage.targetPoint(key), stage.project(view[0])]);
      stage.setProps(all(tiny, true));
      const on = look().props;
      stage.celebrate({ x: tiny.room.minX + 0.4, y: 1, z: tiny.room.minZ + 0.4 });
      for (let i = 0; i < 1800; i++) stage.update(1 / 60);
      const paper: { x: number; y: number; z: number }[] = stage.effects.confetti.particles.filter((p: { alive: boolean }) => p.alive).map(({ x, y, z }: { x: number; y: number; z: number }) => ({ x, y, z }));
      stage.setGoal(GOALS[0]);
      const home = flames();
      stage.setGoal(GOALS[1]);
      const sameRoom = flames();
      stage.setGoal(bell);
      stage.update(1 / 60);
      stage.setProps({ bell: true });
      const rung = look().props;
      stage.stopRun();
      stage.render();
      const reset = look().props;
      const memory: { geometries: number; textures: number }[] = [];
      for (let trip = 0; trip < 7; trip++) {
        for (const goal of [tiny, GOALS[0]]) {
          stage.setGoal(goal);
          for (const done of [false, true]) {
            stage.setProps(all(goal, done), true);
            stage.render();
          }
          memory.push({ ...stage.renderer.info.memory });
        }
      }
      return { before, entered, marked, hop, lamp, bounds, corners, floor, points, on, paper, home, sameRoom, rung, reset, memory };
    },
    { paths: ['/src/render/Stage.ts', '/src/sim/data/goals.ts', TINY], starter: BALL },
  );
  expect(seen.before.props).toEqual({ candle: 'out', grandpa: 'awake', tv: 'on' });
  expect(seen.before.particles).toBeGreaterThan(0);
  expect(seen.entered, '들어선 방은 처음 모습').toEqual({ props: { tv: 'off', grandpa: 'sleep', candle: 'lit' }, particles: 0 });
  expect(seen.bounds.minX).toBeGreaterThanOrEqual(0);
  expect(seen.bounds.minY).toBeGreaterThanOrEqual(0);
  expect(seen.bounds.maxX).toBeLessThanOrEqual(1280);
  expect(seen.bounds.maxY).toBeLessThanOrEqual(720);
  expect(seen.bounds.maxY - seen.bounds.minY, '카메라가 그 방에 맞춤').toBeGreaterThan(600);
  expect(seen.bounds.minY, '그 방의 벽 높이').toBeCloseTo(seen.corners.top.y, 3);
  expect(seen.bounds.maxY, '그 방의 바닥 앞 모서리').toBeCloseTo(seen.corners.low.y, 3);
  for (const side of ['left', 'right'] as const) expect(Math.hypot(seen.floor[side].x - seen.corners[side].x, seen.floor[side].y - seen.corners[side].y), `바닥의 ${side} 모서리`).toBeLessThan(25);
  expect(seen.hop, '앞 방에서 놀란 것이 남지 않음').toBe(0);
  const { guard, lamp } = TINY_ROOM.props;
  [guard.mark.x, guard.mark.y + 0.03, guard.mark.z].forEach((value, i) => expect(seen.marked[i], '목표 표시 자리').toBeCloseTo(value, 5));
  for (const spot of seen.lamp) [lamp.base.x, lamp.base.y + lamp.halfHeight, lamp.base.z].forEach((value, i) => expect(spot[i], '초가 서는 자리').toBeCloseTo(value, 5));
  for (const [target, view] of seen.points) expect(target).toEqual(view);
  expect(seen.on).toEqual({ tv: 'on', grandpa: 'awake', candle: 'out' });
  expect(seen.paper.length).toBeGreaterThan(50);
  for (const { x, y, z } of seen.paper) expect(Math.abs(x) <= TINY_ROOM.maxX && Math.abs(z) <= TINY_ROOM.maxZ && y >= 0, `${x} ${y} ${z}`).toBe(true);
  expect(seen.home).toHaveLength(1);
  expect(seen.sameRoom, '같은 방이면 다시 만들지 않음').toEqual(seen.home);
  expect([seen.rung, seen.reset]).toEqual([{ tv: 'on' }, { tv: 'off' }]);
  const [tinyTrips, homeTrips] = [0, 1].map((room) => seen.memory.filter((_, i) => i >= 4 && i % 2 === room));
  console.log(`ROOM_MEMORY ${JSON.stringify([tinyTrips, homeTrips])}`);
  expect(tinyTrips).toEqual(Array(5).fill(tinyTrips[0]));
  expect(homeTrips).toEqual(Array(5).fill(homeTrips[0]));
  expect(errors).toEqual([]);
});

test('RD-13 소품이 단추 하나뿐인 작은 방에서도 게임이 끝까지 돈다', async ({ page }) => {
  const errors = collectErrors(page);
  await openGame(page);
  await page.evaluate(
    async ({ path, starter }) => {
      const goals = performance.getEntriesByType('resource').find((r) => r.name.includes('/src/sim/data/goals.ts'))?.name ?? '';
      const [{ GOALS }, { BELL_ROOM: bellRoom, tinyGoal }] = await Promise.all([goals, path].map((url) => import(url)));
      GOALS[0] = tinyGoal('bell', starter, bellRoom);
    },
    { path: TINY, starter: BALL },
  );
  await enterBuild(page, 1);
  const { camera, player } = await settleCamera(page);
  expect(player.position, 'P1이 그 방의 첫 자리에 섬').toMatchObject({ x: BELL_ROOM.spawns[0].x, z: BELL_ROOM.spawns[0].z });
  expect(camera.roomBounds?.minX).toBeGreaterThanOrEqual(0);
  expect(camera.roomBounds?.minY).toBeGreaterThanOrEqual(0);
  expect(camera.roomBounds?.maxX).toBeLessThanOrEqual(1280);
  expect(camera.roomBounds?.maxY).toBeLessThanOrEqual(720);
  await expect(page.locator('.float-label.zzz')).toBeHidden();
  expect((await diag(page)).art.props, '그 방의 소품만 그림').toEqual({ tv: 'off' });
  await hold(page, ['KeyW'], 1500);
  const corner = (await diag(page)).player.position;
  expect(corner.x, '왼쪽 벽').toBeCloseTo(BELL_ROOM.minX + 0.28, 2);
  expect(corner.z, '뒷벽').toBeCloseTo(BELL_ROOM.minZ + 0.28, 2);
  await hold(page, ['KeyD'], 1500);
  expect((await diag(page)).player.position.x, '작업대에 걸림').toBeCloseTo(BELL_ROOM.furniture[0].box.min.x - 0.28, 2);
  await hold(page, ['Space'], 800);
  await waitPhase(page, 'result');
  const ended = await diag(page);
  expect(ended.run, '단추가 눌림').toMatchObject({ success: true });
  expect(ended.player.position, '그 방의 구경 자리').toMatchObject({ x: BELL_ROOM.spectatorHomes[0].x, z: BELL_ROOM.spectatorHomes[0].z });
  await expect(page.locator('.float-label.zzz')).toBeHidden();
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('title'));
  await waitPhase(page, 'title');
  const { camera: titleCamera, art } = await settleCamera(page);
  const { left, front, right } = titleCamera.floor;
  const [width, depth] = [BELL_ROOM.maxX - BELL_ROOM.minX + 0.2, BELL_ROOM.maxZ - BELL_ROOM.minZ + 0.2];
  BELL_ROOM.titleSpots.forEach((spot, i) => {
    const [across, back] = [(BELL_ROOM.maxX + 0.05 - spot.x) / width, (BELL_ROOM.maxZ + 0.05 - spot.z) / depth];
    expect(art.characters[i].head?.x, `시작 화면의 ${i + 1}번 자리`).toBeCloseTo(front.x + across * (left.x - front.x) + back * (right.x - front.x), 0);
  });
  expect(errors).toEqual([]);
});
