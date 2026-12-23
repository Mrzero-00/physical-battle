// 플레이 테스트 (2인 실제 입력·모의 패드·세 목표 완주·실패와 수리·리플레이 해시, 캐릭터 반응·소품·연출·글자 대비)
import { expect, test, type Page } from '@playwright/test';
import { SCENE_COLORS } from '../src/render/palette';
import { GOALS } from '../src/sim/data/goals';
import type { Layout } from '../src/sim/layout';
import { loadRapier } from '../src/sim/rapier';
import { simulate } from '../src/sim/run';
import { M1_SOLUTIONS } from './fixtures/m1-solutions';
import { closeup, collectErrors, diag, enterBuild, hold, loadLayout, openGame, recordRuns, runLog, sampleDiag, settleCamera, waitPhase, type Diag } from './helpers/game';
import { colorHex, contrastOf, cssColor } from './helpers/ui-contrast';

const SHOTS = 'artifacts/m1';
const ART = 'artifacts/art';
const FRESH_PROPS = { grandpa: 'sleep', candle: 'lit', tv: 'off' };

const POSE_PAIR: Layout = {
  placements: [],
  bodies: [
    { player: 0, pose: 'pillar', gx: -7, gz: 11, yMm: 0, rot: 20 },
    { player: 1, pose: 'slope', gx: 0, gz: 11, yMm: 0, rot: 20 },
  ],
};

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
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

async function expectContrast(page: Page, selector: string, least: number): Promise<void> {
  expect(await contrastOf(page, selector, SCENE_COLORS.background), `AP-15 ${selector} 글자 대비`).toBeGreaterThanOrEqual(least);
}

async function expectResultView(page: Page): Promise<void> {
  const card = await page.locator('#screen-result .result-card').boundingBox();
  if (!card) throw new Error('missing result card');
  const expectHeads = (d: Diag) => {
    for (const { head } of d.art.characters.filter((c) => c.visible)) {
      if (!head) throw new Error('missing head');
      expect(head.x >= 0 && head.x <= 1280 && head.y >= 0 && head.y <= 720, `AP-11 머리가 화면 안 ${JSON.stringify(head)}`).toBe(true);
      expect(head.x >= card.x && head.x <= card.x + card.width && head.y >= card.y && head.y <= card.y + card.height, 'AP-11 머리가 결과 카드와 겹침').toBe(false);
    }
  };
  expectHeads(await diag(page));
  const settled = await settleCamera(page);
  expectHeads(settled);
  const { minX, maxX, minY, maxY } = settled.camera.roomBounds;
  expect(maxX, 'AP-11 방이 결과 카드 왼쪽에 들어옴').toBeLessThan(card.x);
  expect(Math.min(minX, minY), 'AP-11 방이 화면 안').toBeGreaterThanOrEqual(0);
  expect(maxY, 'AP-11 방이 화면 안').toBeLessThanOrEqual(720);
}

function expectCalm(d: Diag): void {
  for (const c of d.art.characters) expect(['idle', 'walk'], 'AP-11 result를 떠난 뒤 mood').toContain(c.mood);
  expect(d.art.fx.active, 'AP-13 result를 떠난 뒤 연출이 비워짐').toBe(0);
}

test.setTimeout(300_000);

test('AC-16~AC-27 M1 한 판을 끝까지 진행한다', async ({ page }) => {
  const errors = collectErrors(page);
  await recordRuns(page);
  await page.addInitScript(() => {
    const state = { connected: false, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    (window as unknown as { __mockPad: typeof state }).__mockPad = state;
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => (state.connected ? [{ id: 'mock', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: state.axes, buttons: state.buttons }, null, null, null] : [null, null, null, null]),
    });
  });

  await openGame(page);
  await expect(page.locator('#screen-title')).toBeVisible();
  for (const text of ['혼자 하기', '둘이 하기', 'P1 키보드', 'P2 키보드', '패드']) await expect(page.locator('#screen-title')).toContainText(text);
  await expectContrast(page, '.controls td', 4.5);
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
  expect((await diag(page)).art.props, 'AP-12 첫 목표 build').toEqual(FRESH_PROPS);
  await expectContrast(page, '.timer-box strong', 4.5);
  await expectContrast(page, '.player-card .part', 4.5);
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
  await expect.poll(async () => (await diag(page)).players[1].rot).toBe((sel.players[1].rot + 23) % 24);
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
  await expect(page.locator('.banner')).toHaveClass(/visible/);
  await expectContrast(page, '.banner', 3);
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.run?.tick ?? 0) > 90);
  await shot(page, '06-action');
  const first = await runAndWaitResult(page, null);
  expect(first.run?.success).toBe(true);
  expect(first.run?.stars ?? 0).toBeGreaterThanOrEqual(1);
  expect(first.run?.stages).toBe(first.run?.chain.length);
  expect(first.slowMoShown).toBe(true);
  expect(first.art.characters[0], 'AP-11 굳은 P1').toMatchObject({ frozen: true, visible: false, mood: 'cheer' });
  expect(first.art.characters[1].mood, 'AP-11 구경하던 P2').toBe('cheer');
  expect(first.art.props.candle, 'AP-12 촛불').toBe('out');
  expect(first.art.fx.confettiBursts, 'AP-13 색종이').toBeGreaterThanOrEqual(1);
  expect(first.art.fx.dustPuffs, 'AP-13 먼지').toBeGreaterThanOrEqual(1);
  const cheering = await sampleDiag(page, 1000, 50);
  expect(Math.max(...cheering.map((s) => s.d.art.characters[1].lift)), 'AP-11 점프 높이').toBeGreaterThanOrEqual(0.15);
  await expectResultView(page);
  await expectContrast(page, '#screen-result .reason', 4.5);
  await expectContrast(page, '.result-card h2', 3);
  const okColor = await colorHex(page, '.result-card h2');
  expect(okColor, 'AP-15 성공 제목 색').toBe(await cssColor(page, '--ok'));
  expect((await diag(page)).art.fx.active, 'AP-13 07 촬영 때 색종이').toBeGreaterThan(0);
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

  await page.keyboard.press('KeyF');
  await waitPhase(page, 'replay');
  await page.keyboard.press('Space');
  await waitPhase(page, 'result');
  const skipped = await diag(page);
  expect(skipped.replay, '건너뛴 리플레이도 같은 결과').toMatchObject({ hash: first.run?.hash, matches: true });
  expect(skipped.art.props.candle, 'AP-12 건너뛴 리플레이').toBe('out');
  expect(skipped.art.fx.active, 'AP-13 건너뛰면 새 연출이 없음').toBe(0);

  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  expectCalm(await diag(page));
  await page.keyboard.press('Enter');
  await waitPhase(page, 'build');
  const secondBuild = await diag(page);
  expectCalm(secondBuild);
  expect(secondBuild.art.props, 'AP-12 둘째 목표 build').toEqual(FRESH_PROPS);
  await loadLayout(page, solution('wake_grandpa'));
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(1));
  const second = await runAndWaitResult(page, null);
  expect(second.run?.success).toBe(true);
  expect(second.run?.stages).toBe(second.run?.chain.length);
  expect(second.art.props.grandpa, 'AP-12 할아버지').toBe('awake');
  expect(second.art.characters.map((c) => c.mood), 'AP-11 둘 다 기뻐함').toEqual(['cheer', 'cheer']);
  await closeup(page, `${ART}/cheer.png`, [0, 1], 800, 450);

  await page.keyboard.press('Enter');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  expect((await diag(page)).art.props, 'AP-12 셋째 목표 build').toEqual(FRESH_PROPS);
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await diag(page)).placementCount).toBe(1);
  const fail = await runAndWaitResult(page, 'Enter');
  expect(fail.run?.success).toBe(false);
  expect(fail.run?.breakPoint).toBeTruthy();
  await expect(page.locator('#screen-result .chip.broken')).toHaveCount(1);
  await expect(page.locator('.float-label.break')).toBeVisible();
  for (const c of fail.art.characters) {
    expect(c, 'AP-11 실패한 result').toMatchObject({ visible: true, mood: 'slump' });
    expect(c.squash, 'AP-11 낮아진 몸').toBeLessThanOrEqual(0.92);
  }
  await expectResultView(page);
  await expectContrast(page, '.result-card h2', 3);
  const failColor = await colorHex(page, '.result-card h2');
  expect(failColor, 'AP-15 실패 제목 색').toBe(await cssColor(page, '--danger'));
  expect(failColor, 'AP-15 제목 색 구분').not.toBe(okColor);
  await shot(page, '10-result-fail');
  await closeup(page, `${ART}/slump.png`, [0, 1], 800, 450);
  const placedBefore = fail.placementCount;
  await page.keyboard.press('Space');
  await waitPhase(page, 'repair');
  const repair = await diag(page);
  expect(repair.buildTimeLeft).toBeLessThanOrEqual(30);
  expect(repair.placementCount).toBe(placedBefore);
  expectCalm(repair);
  await shot(page, '11-repair');
  await loadLayout(page, solution('tv_on'));
  const third = await runAndWaitResult(page, 'Space');
  expect(third.run?.success).toBe(true);
  expect(third.run?.stars ?? 0).toBeGreaterThanOrEqual(1);
  expect(third.art.props.tv, 'AP-12 TV').toBe('on');

  await page.keyboard.press('Space');
  await waitPhase(page, 'summary');
  const summary = await diag(page);
  expectCalm(summary);
  expect(summary.session.totalStars).toBeGreaterThanOrEqual(3);
  await expect(page.locator('#screen-summary tbody tr')).toHaveCount(3);
  await expectContrast(page, '.summary-table td', 4.5);
  await shot(page, '09-summary');

  expect(summary.audio.place).toBeGreaterThanOrEqual(1);
  expect(summary.audio.success).toBeGreaterThanOrEqual(1);
  expect(summary.audio.fail).toBeGreaterThanOrEqual(1);

  const log = await runLog(page);
  const running = log.filter((s) => s.phase !== 'result' && s.tick > 20);
  expect(running.length).toBeGreaterThan(30);
  expect(new Set(running.flatMap((s) => s.moods)), 'AP-11 작동 중 구경 캐릭터').toEqual(new Set(['watch']));
  const calls = Math.max(...log.filter((s) => s.tick > 20).map((s) => s.calls));
  console.log(`ART_CALLS max=${calls} samples=${log.length} afterSuccess=${running.filter((s) => s.success).length}`);
  expect(calls, 'AP-14 draw calls').toBeLessThanOrEqual(300);
  expect(errors).toEqual([]);
});

test('AP-9·AP-10 캐릭터가 걷고, 멈추면 카메라를 보고, 깜빡이고, 얼굴 있는 자세로 굳는다', async ({ page }) => {
  const errors = collectErrors(page);
  await openGame(page);
  await enterBuild(page, 2);
  const started = Date.now();
  await page.keyboard.down('KeyD');
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.art.characters.every((c) => c.mood === 'walk'));
  const samples = await sampleDiag(page, 1000, 50);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.up('KeyD');
  const walking = samples.map((s) => ({ t: s.t, c: s.d.art.characters[0] }));
  expect(new Set(walking.map((s) => s.c.mood)), 'AP-10 걷기').toEqual(new Set(['walk']));
  const squash = walking.map((s) => s.c.squash);
  expect(Math.max(...squash) - Math.min(...squash), 'AP-10 스쿼시').toBeGreaterThanOrEqual(0.06);
  expect(Math.max(...walking.map((s) => s.c.lift)), 'AP-10 튀는 높이').toBeGreaterThanOrEqual(0.04);
  expect(Math.min(...walking.filter((s) => s.t > 400).map((s) => s.c.faceMove)), 'AP-10 이동 방향').toBeGreaterThanOrEqual(0.9);

  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.art.characters[0].mood === 'idle', undefined, { timeout: 500 });
  const stopped = await diag(page);
  await page.waitForTimeout(1500);
  const rested = await diag(page);
  expect(rested.art.characters[0].mood, 'AP-10 멈춤').toBe('idle');
  expect(rested.art.characters[0].faceCamera, 'AP-10 카메라 보기').toBeGreaterThanOrEqual(0.7);
  const spot = (d: Diag) => [d.players[0].ghost?.gx, d.players[0].ghost?.gz];
  expect(spot(rested), 'AP-10 고스트는 그대로').toEqual(spot(stopped));
  await closeup(page, `${ART}/faces.png`, [0, 1], 900, 660);

  for (const key of ['KeyF', 'KeyE', 'KeyR']) {
    await expect.poll(async () => (await diag(page)).art.characters[0].faceCamera, { message: `AP-10 ${key} 전에 카메라 보기` }).toBeGreaterThanOrEqual(0.9);
    await page.keyboard.press(key);
    const turned = await sampleDiag(page, 300, 30);
    expect(turned[turned.length - 1].d.art.characters[0].faceMove, `AP-10 ${key} 뒤 이동 방향`).toBeGreaterThanOrEqual(0.9);
  }

  await page.waitForTimeout(Math.max(0, 8000 - (Date.now() - started)));
  for (const c of (await diag(page)).art.characters) {
    expect(c.visible).toBe(true);
    expect(c.blinks, 'AP-10 깜빡임').toBeGreaterThanOrEqual(1);
  }
  await loadLayout(page, POSE_PAIR);
  await expect.poll(async () => (await diag(page)).art.characters.map((c) => c.frozen)).toEqual([true, true]);
  await closeup(page, `${ART}/poses.png`, [0, 1], 800, 450);

  const winning = solution('candle_out', 3);
  await loadLayout(page, { ...winning, placements: winning.placements.filter((p) => p.kind !== 'fan') });
  const built = await settleCamera(page);
  await page.evaluate(() => {
    window.__THREE_GAME_TEST_HOOKS__?.setTimeScale(8);
    window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0);
  });
  await waitPhase(page, 'result');
  expect((await diag(page)).run, '도미노에 맞은 굳은 몸이 쓰러짐').toMatchObject({ success: false, chain: expect.arrayContaining([expect.stringContaining('P1')]) });
  await page.keyboard.press('Space');
  await waitPhase(page, 'repair');
  const repaired = await settleCamera(page);
  expect(repaired.art.characters[0].frozen).toBe(true);
  const [from, to] = [built, repaired].map((d) => d.art.characters[0].head);
  if (!from || !to) throw new Error('missing head');
  expect(Math.hypot(to.x - from.x, to.y - from.y), '수리 단계의 머리 위치는 build와 같음').toBeLessThan(1);
  expect(errors).toEqual([]);
});
