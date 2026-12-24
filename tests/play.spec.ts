// 플레이 테스트 (2인·4인 실제 입력, 모의 패드와 끊김, 첫 판 안내, 몸 자세 넷, 세 목표 완주, 실패와 수리, 작동 중 개입과 마지막 기회, 리플레이 해시, 클립 저장, 캐릭터 반응·연출·글자 대비)
import { expect, test, type Page } from '@playwright/test';
import type { DeviceId } from '../src/input/devices';
import { planClip } from '../src/game/clipPlan';
import { SCENE_COLORS } from '../src/render/palette';
import { GOALS } from '../src/sim/data/goals';
import { POSES, type PoseKind } from '../src/sim/data/parts';
import type { Layout } from '../src/sim/layout';
import { loadRapier, type Rapier } from '../src/sim/rapier';
import { RunSim, simulate, type RunOutcome } from '../src/sim/run';
import { M1_SOLUTIONS } from './fixtures/m1-solutions';
import { RESCUES } from './fixtures/m2-rescues';
import { BELLY_BUMP, FOUR_BODIES, FOUR_POSES, POSE_ROW } from './fixtures/party-layouts';
import { actAtOnce, changedShare, colorsIn, onFloor, openClip, watchClip, type ClipSample } from './helpers/clip';
import { closeup, collectErrors, diag, enterBuild, hold, joinParty, loadLayout, openGame, recordRuns, runLog, sampleDiag, settleCamera, waitPhase, type Diag } from './helpers/game';
import { installPads, setPad, tapPad, tapTogether, waitFrames, walkPad, type PadButton } from './helpers/pads';
import { colorHex, contrastOf, cssColor } from './helpers/ui-contrast';

const SHOTS = 'artifacts/m1';
const ART = 'artifacts/art';
const PARTY = 'artifacts/m2';
const FRESH_PROPS = { grandpa: 'sleep', candle: 'lit', tv: 'off' };

const POSE_PAIR: Layout = {
  placements: [],
  bodies: [
    { player: 0, pose: 'pillar', gx: -7, gz: 11, yMm: 0, rot: 20 },
    { player: 1, pose: 'slope', gx: 0, gz: 11, yMm: 0, rot: 20 },
  ],
};

async function shot(page: Page, name: string, folder = SHOTS): Promise<void> {
  await page.screenshot({ path: `${folder}/${name}.png` });
}

function solution(goal: string, minStars = 1): Layout {
  const s = M1_SOLUTIONS.find((x) => x.goal === goal && x.minStars >= minStars) ?? M1_SOLUTIONS.find((x) => x.goal === goal);
  if (!s) throw new Error(goal);
  return s.layout;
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

function partyOf(d: Diag): string[] {
  return d.party.map((p) => p.devices.join('+'));
}

async function boxOf(page: Page, selector: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`missing ${selector}`);
  return box;
}

async function expectTags(page: Page, players: number[], message: string): Promise<void> {
  const { tags, heads } = await page.evaluate(() => ({
    tags: [...document.querySelectorAll('.name-tag:not([hidden])')].map((t) => ({ text: t.textContent ?? '', bottom: t.getBoundingClientRect().bottom })),
    heads: window.__THREE_GAME_DIAGNOSTICS__?.art.characters.map((c) => c.head?.y ?? -1) ?? [],
  }));
  expect(tags.map((t) => t.text.slice(0, 2)), `PT-15 ${message} 이름표`).toEqual(players.map((p) => `P${p + 1}`));
  tags.forEach((t, i) => expect(t.bottom, `PT-15 ${message} P${players[i] + 1} 이름표가 머리 위`).toBeLessThanOrEqual(heads[players[i]]));
  const aside = await page.evaluate(() =>
    [...document.querySelectorAll('.name-tag:not([hidden])')].map((t) => {
      const { left, right } = t.getBoundingClientRect();
      const head = window.__THREE_GAME_DIAGNOSTICS__?.art.characters[Number(t.textContent?.slice(1, 2)) - 1].head;
      return left < 9 || right > innerWidth - 9 ? 0 : Math.abs((left + right) / 2 - (head?.x ?? 0));
    }),
  );
  expect(Math.max(0, ...aside), `GD-8 ${message} 이름표의 가운데가 머리 위`).toBeLessThan(15);
  if (tags.length > 0) await expectContrast(page, '.name-tag:not([hidden])', 4.5);
}

async function expectCardsClear(page: Page, d: Diag): Promise<void> {
  const { left, front, right } = d.camera.floor;
  const edge = (x: number) => (x <= front.x ? left.y + ((x - left.x) / (front.x - left.x)) * (front.y - left.y) : front.y + ((x - front.x) / (right.x - front.x)) * (right.y - front.y));
  for (let player = 1; player <= d.mode; player++) {
    const card = await boxOf(page, `.player-card.p${player}`);
    const onLeft = player % 2 === 1;
    expect(card.x < 640, `PT-11 P${player} 카드 쪽`).toBe(onLeft);
    expect(card.y - edge(onLeft ? card.x + card.width : card.x), `PT-11 P${player} 카드가 방을 가리지 않음`).toBeGreaterThanOrEqual(8);
  }
}

function expectCalm(d: Diag): void {
  for (const c of d.art.characters) expect(['idle', 'walk'], 'AP-11 result를 떠난 뒤 mood').toContain(c.mood);
  expect(d.art.fx.active, 'AP-13 result를 떠난 뒤 연출이 비워짐').toBe(0);
}

function rescue(kind: string): Layout {
  const found = RESCUES.find((r) => r.inWindow && r.nudge.kind === kind);
  if (!found) throw new Error(kind);
  return found.layout;
}

async function startRun(page: Page, layout: Layout, timeScale: number): Promise<void> {
  await loadLayout(page, layout);
  await page.evaluate((scale) => {
    window.__THREE_GAME_TEST_HOOKS__?.setTimeScale(scale);
    window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0);
  }, timeScale);
  await waitPhase(page, 'action');
}

async function setSpeed(page: Page, timeScale: number): Promise<void> {
  await page.evaluate((scale) => window.__THREE_GAME_TEST_HOOKS__?.setTimeScale(scale), timeScale);
}

async function skipGoals(page: Page, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    await startRun(page, { placements: [], bodies: [] }, 8);
    await waitPhase(page, 'result');
    await page.keyboard.down('KeyR');
    await waitPhase(page, 'goal');
    await page.keyboard.up('KeyR');
    await page.keyboard.press('Space');
    await waitPhase(page, 'build');
  }
}

async function waitLastChance(page: Page): Promise<Diag> {
  await page.waitForFunction(() => typeof window.__THREE_GAME_DIAGNOSTICS__?.run?.lastChance === 'number');
  await setSpeed(page, 1);
  return diag(page);
}

async function walkKeys(page: Page, player: number, route: [number, number][]): Promise<void> {
  const held = new Set<string>();
  const until = Date.now() + 5000;
  let leg = 0;
  while (leg < route.length) {
    const { position } = (await diag(page)).players[player];
    const [dx, dz] = [route[leg][0] - position.x, route[leg][1] - position.z];
    const right = (dx - dz) * Math.SQRT1_2;
    const down = (dx + dz) * Math.SQRT1_2;
    const want: string[] = [];
    if (Math.abs(right) > 0.12) want.push(right > 0 ? 'KeyD' : 'KeyA');
    if (Math.abs(down) > 0.12) want.push(down > 0 ? 'KeyS' : 'KeyW');
    for (const code of [...held].filter((c) => !want.includes(c))) {
      await page.keyboard.up(code);
      held.delete(code);
    }
    if (want.length === 0) leg += 1;
    expect(Date.now(), `P${player + 1}가 키보드로 ${JSON.stringify(route)} 걷기`).toBeLessThan(until);
    for (const code of want.filter((c) => !held.has(c))) {
      await page.keyboard.down(code);
      held.add(code);
    }
  }
}

async function pressEveryFrame(page: Page, codes: string[]): Promise<string[]> {
  return page.evaluate(
    (codes) =>
      new Promise<string[]>((resolve) => {
        const seen = new Set<string>();
        const step = () => {
          const d = window.__THREE_GAME_DIAGNOSTICS__;
          if (!d) throw new Error('no diagnostics');
          seen.add(`${d.phase}${d.run?.lastChance ? '+창' : ''}${d.resultLock > 0 ? '+잠금' : ''}`);
          if (d.phase === 'result' && d.resultLock === 0) {
            resolve([...seen]);
            return;
          }
          for (const type of ['keydown', 'keyup']) for (const code of codes) window.dispatchEvent(new KeyboardEvent(type, { code }));
          requestAnimationFrame(step);
        };
        step();
      }),
    codes,
  );
}

async function clickSkipWhileLocked(page: Page): Promise<{ lock: number; ticks: number; chances: number }> {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        let ticks = 0;
        let chances = 0;
        const step = () => {
          const d = window.__THREE_GAME_DIAGNOSTICS__;
          if (!d) throw new Error('no diagnostics');
          if (d.phase !== 'result') {
            ticks = Math.max(ticks, d.run?.tick ?? 0);
            chances += typeof d.run?.lastChance === 'number' ? 1 : 0;
            requestAnimationFrame(step);
            return;
          }
          document.querySelector<HTMLButtonElement>('#screen-result [data-act="skip"]')?.click();
          resolve({ lock: d.resultLock, ticks, chances });
        };
        step();
      }),
  );
}

function hintSteps(d: Diag): (string | null)[] {
  return d.guide.hints.map((h) => h?.step ?? null);
}

async function waitHint(page: Page, player: number, step: string | null, message: string): Promise<void> {
  await expect.poll(async () => hintSteps(await diag(page))[player], { message: `${message} P${player + 1}`, intervals: [20], timeout: 3000 }).toBe(step);
}

async function waitGhost(page: Page, state: 'place' | 'reject'): Promise<void> {
  await page.waitForFunction((want) => window.__THREE_GAME_DIAGNOSTICS__?.players[0].ghost?.state === want, state, { timeout: 5000 });
}

async function walkUntilGhost(page: Page, key: string, state: 'place' | 'reject'): Promise<void> {
  await page.keyboard.down(key);
  await waitGhost(page, state);
  await page.keyboard.up(key);
}

async function walkMeters(page: Page, key: string, meters: number, player = 0): Promise<void> {
  const { x, z } = (await diag(page)).players[player].position;
  await page.keyboard.down(key);
  await page.waitForFunction(
    ([i, x, z, far]) => {
      const at = window.__THREE_GAME_DIAGNOSTICS__?.players[i].position;
      return at !== undefined && Math.hypot(at.x - x, at.z - z) >= far;
    },
    [player, x, z, meters],
    { timeout: 5000 },
  );
  await page.keyboard.up(key);
}

async function expectNoGuide(page: Page, message: string): Promise<void> {
  const { guide } = await diag(page);
  expect([guide.hints.filter((h) => h !== null), guide.path, guide.ghost], `GD-7 ${message}`).toEqual([[], null, null]);
  await expect(page.locator('.head-tag:not([hidden]) .guide'), `GD-7 ${message}`).toHaveCount(0);
}

async function expectFreshGuide(page: Page, message: string): Promise<void> {
  const d = await diag(page);
  expect([hintSteps(d), d.guide.path], `GD-7 ${message}`).toEqual([Array(d.mode).fill('walk'), 'loop']);
}

async function ghostTravel(page: Page, ms: number): Promise<number> {
  const spots = (await sampleDiag(page, ms, 40)).map((s) => s.d.guide.ghost);
  const [first] = spots;
  return Math.max(...spots.map((p) => (p && first ? Math.hypot(p.x - first.x, p.y - first.y) : NaN)));
}

async function expectApart(page: Page, message: string): Promise<void> {
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.head-tag:not([hidden]), .timer-box, .last-chance')].map((e) => e.getBoundingClientRect().toJSON() as DOMRect).filter((r) => r.width > 0));
  boxes.forEach((a, i) => {
    expect(Math.min(a.left, a.top, 1280 - a.right, 720 - a.bottom), `GD-8 ${message} 화면 안`).toBeGreaterThanOrEqual(0);
    for (const b of boxes.slice(i + 1)) expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom, `GD-8 ${message} ${JSON.stringify([a, b])}`).toBe(false);
  });
  const blind = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.head-tag')].flatMap((tag, i) => {
      const head = window.__THREE_GAME_DIAGNOSTICS__?.art.characters[i].head;
      const { left, right, top, bottom } = tag.getBoundingClientRect();
      return head && !tag.hidden && left < head.x + 13 && right > head.x - 13 && top < head.y + 26 && bottom > head.y + 17 ? [`P${i + 1} ${Math.round(bottom - head.y)}px`] : [];
    }),
  );
  expect(blind, `GD-9 ${message} 제 글자 판이 제 눈을 덮음`).toEqual([]);
}

function expectSameRun(d: Diag, node: RunOutcome, message: string): void {
  expect(d.run, message).toMatchObject({ hash: node.hash, tick: node.endTick, stages: node.stages, success: node.success, nudges: node.nudges });
}

function hiddenBy(sample: ClipSample, point: { x: number; y: number } | null): string[] {
  if (!point || point.x < 0 || point.x > 1280 || point.y < 0 || point.y > 720) return ['화면 밖'];
  return sample.clip.texts.filter((t) => t.size > 36 && point.x > t.x - 24 && point.x < t.x + t.width + 24 && point.y > t.y - 12 && point.y < t.y + t.height + 12).map((t) => t.text);
}

type Move = 'freeze' | 'cycle' | 'left' | 'right';
const SEAT_KEYS: Record<Move, [string, string, PadButton]> = {
  freeze: ['KeyC', 'Quote', 'y'],
  cycle: ['KeyR', 'Semicolon', 'x'],
  left: ['KeyQ', 'Comma', 'lb'],
  right: ['KeyE', 'Period', 'rb'],
};

async function everyone(page: Page, move: Move): Promise<void> {
  const [left, right, button] = SEAT_KEYS[move];
  await page.keyboard.press(left);
  await page.keyboard.press(right);
  await tapTogether(page, [[0, button], [1, button]]);
}

async function poseNames(page: Page): Promise<(string | null)[]> {
  const { names, bad } = await page.evaluate(() => {
    const bad: string[] = [];
    const names = [1, 2, 3, 4].map((n) => {
      const popups = [...document.querySelectorAll(`.popup.p${n}`)];
      const plate = document.querySelector(`.head-tag.p${n}:not([hidden])`)?.getBoundingClientRect();
      if (popups.length > 1) bad.push(`P${n} ${popups.length}개`);
      for (const { left, right, top, bottom } of popups.map((p) => p.getBoundingClientRect())) {
        if (plate && left < plate.right && plate.left < right && top < plate.bottom && plate.top < bottom) bad.push(`P${n} 글자 판과 겹침`);
        if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) bad.push(`P${n} 화면 밖`);
      }
      return popups[0]?.textContent ?? null;
    });
    return { names, bad };
  });
  expect(bad, 'PO-9 떠오르는 자세 이름').toEqual([]);
  return names;
}

test.setTimeout(300_000);

test('AC-16~AC-27 M1 한 판을 끝까지 진행한다', async ({ page }) => {
  const errors = collectErrors(page);
  await recordRuns(page);
  await installPads(page);

  await openGame(page);
  await expect(page.locator('#screen-title')).toBeVisible();
  for (const text of ['혼자 하기', '둘이 하기', '키보드 왼쪽', '키보드 오른쪽', '패드']) await expect(page.locator('#screen-title')).toContainText(text);
  await expectContrast(page, '.controls td', 4.5);
  await shot(page, '01-title');

  await page.keyboard.press('Digit2');
  await waitPhase(page, 'goal');
  const goalCard = page.locator('#screen-goal');
  await expect(goalCard).toContainText(GOALS[0].title);
  await expect(goalCard.locator('.stars li')).toHaveCount(3);
  await expect(goalCard.locator('.chip').first()).toBeVisible();
  await settleCamera(page);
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
  await page.keyboard.press('KeyR');
  await expect.poll(async () => (await diag(page)).players[0].frozen, 'AC-20 바꾸기 키는 다음 자세').toMatch(/slope|bumper|curl/);
  await shot(page, '05-frozen');
  await page.keyboard.press('KeyC');
  await expect.poll(async () => (await diag(page)).players[0].frozen, 'AC-20 굳히기 키 한 번에 풀림').toBe(null);
  await page.keyboard.press('Quote');
  await expect.poll(async () => (await diag(page)).players[1].frozen).toBe(null);

  await hold(page, ['KeyS'], 2500);
  const corner = await diag(page);
  expect(corner.players[0].ghost?.state).toBe('reject');
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(150);
  expect((await diag(page)).placementCount).toBe(corner.placementCount);

  await setPad(page, 0, { connected: true });
  await expect.poll(async () => (await diag(page)).gamepads).toBe(1);
  const padStart = (await diag(page)).players[0].position;
  await setPad(page, 0, { stick: [-1, -1] });
  await page.waitForTimeout(450);
  await setPad(page, 0, { stick: [0, 0] });
  const padEnd = (await diag(page)).players[0].position;
  expect(Math.hypot(padEnd.x - padStart.x, padEnd.z - padStart.z)).toBeGreaterThan(0.3);
  const padGhost = await diag(page);
  expect(padGhost.players[0].ghost?.state).toBe('place');
  await tapPad(page, 0, 'a');
  await expect.poll(async () => (await diag(page)).placementCount).toBe(padGhost.placementCount + 1);
  await setPad(page, 0, { connected: false });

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
  expect(second.art.characters.slice(0, 2).map((c) => c.mood), 'AP-11 둘 다 기뻐함').toEqual(['cheer', 'cheer']);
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
  for (const c of fail.art.characters.slice(0, 2)) {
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
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.art.characters.slice(0, 2).every((c) => c.mood === 'walk'), undefined, { timeout: 500 });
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
  for (const c of (await diag(page)).art.characters.slice(0, 2)) {
    expect(c.visible).toBe(true);
    expect(c.blinks, 'AP-10 깜빡임').toBeGreaterThanOrEqual(1);
  }
  await loadLayout(page, POSE_PAIR);
  await expect.poll(async () => (await diag(page)).art.characters.slice(0, 2).map((c) => c.frozen)).toEqual([true, true]);
  await closeup(page, `${ART}/poses.png`, [0, 1], 800, 450);

  const winning = solution('candle_out', 3);
  await loadLayout(page, { ...winning, placements: winning.placements.filter((p) => p.kind !== 'fan') });
  const built = await settleCamera(page);
  await page.evaluate(() => {
    window.__THREE_GAME_TEST_HOOKS__?.setTimeScale(8);
    window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0);
  });
  await waitPhase(page, 'result');
  const fallen = await settleCamera(page);
  expect(fallen.run, '도미노에 맞은 굳은 몸이 쓰러짐').toMatchObject({ success: false, chain: expect.arrayContaining([expect.stringContaining('P1')]) });
  await page.keyboard.press('Space');
  await waitPhase(page, 'repair');
  const repaired = await settleCamera(page);
  expect(repaired.art.characters[0].frozen).toBe(true);
  const headGap = (a: Diag, b: Diag) => {
    const [from, to] = [a, b].map((d) => d.art.characters[0].head);
    if (!from || !to) throw new Error('missing head');
    return Math.hypot(to.x - from.x, to.y - from.y);
  };
  expect(headGap(built, repaired), '수리 단계의 머리 위치는 build와 같음').toBeLessThan(1);
  await page.evaluate((layout) => {
    window.__THREE_GAME_TEST_HOOKS__?.loadLayout(layout);
    window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0);
  }, { ...winning, placements: winning.placements.filter((p) => p.kind !== 'fan').map((p) => ({ ...p, id: p.id + 10 })) });
  await waitPhase(page, 'result');
  expect(headGap(fallen, await settleCamera(page)), 'PT-15 배치가 바뀐 프레임에 작동해도 넘어진 몸을 따라감').toBeLessThan(1);
  expect(errors).toEqual([]);
});

test('GD-3·GD-5·GD-8~GD-10 네 명이 첫 빌드에서 각자 자기 키로 안내를 따라 한다', async ({ page }) => {
  test.setTimeout(22_000);
  const errors = collectErrors(page);
  await recordRuns(page);
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left', 'kb-right', 'pad0', 'pad1']);
  await expectNoGuide(page, '시작 화면');
  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await waitFrames(page);
  await expectNoGuide(page, '목표 카드');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  await waitFrames(page);

  const opened = await diag(page);
  const pads = { step: 'walk', text: '걷기', keys: ['왼스틱'], pad: true };
  expect(opened.guide.hints, 'GD-3 처음에는 모두 걷기').toEqual([
    { step: 'walk', text: '걷기', keys: ['W', 'A', 'S', 'D'], pad: false },
    { step: 'walk', text: '걷기', keys: ['↑', '←', '↓', '→'], pad: false },
    pads,
    pads,
  ]);
  expect(opened.guide.path, 'GD-5').toBe('loop');
  await settleCamera(page);
  expect(await ghostTravel(page, 600), 'GD-5 유령이 구름').toBeGreaterThan(20);
  await expectTags(page, [0, 1, 2, 3], '첫 안내');
  await expectApart(page, '시작 자리');
  await shot(page, 'guide-start', PARTY);
  expect((await diag(page)).renderer.calls, 'GD-10 유령과 점이 있는 빌드').toBeLessThanOrEqual(300);

  await page.keyboard.down('KeyW');
  await waitHint(page, 0, 'place', 'GD-3 걸으면 놓기');
  await page.keyboard.up('KeyW');
  expect(hintSteps(await diag(page)), 'GD-3 걸은 사람만 다음으로').toEqual(['place', 'walk', 'walk', 'walk']);
  await page.keyboard.down('ArrowLeft');
  await waitHint(page, 1, 'place', 'GD-3 걸으면 놓기');
  await page.keyboard.up('ArrowLeft');
  await Promise.all([walkPad(page, 0, 2, [[-2.28, 2.47]]), walkPad(page, 1, 3, [[0.72, 2.47]])]);
  for (const p of [2, 3]) await waitHint(page, p, 'place', 'GD-3 걸으면 놓기');

  await page.keyboard.press('KeyF');
  await waitHint(page, 0, 'cycle', 'GD-3 놓으면 바꾸기');
  expect((await diag(page)).guide, 'GD-5 놓으면 점만').toMatchObject({ path: 'line', ghost: null });
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await diag(page)).placementCount, { intervals: [20] }).toBe(0);
  expect((await diag(page)).guide, 'GD-5 다시 집어도 점만').toMatchObject({ path: 'line', ghost: null });
  await page.keyboard.press('KeyF');
  await page.keyboard.press('Slash');
  await tapTogether(page, [[0, 'a'], [1, 'a']]);
  const aside = { step: 'cycle', text: '빈 곳으로' };
  await expect.poll(async () => (await diag(page)).guide.hints, { message: 'GD-2 놓은 자리에 서 있으면 모두 빈 곳으로', intervals: [20] }).toEqual([
    { ...aside, keys: ['W', 'A', 'S', 'D'], pad: false },
    { ...aside, keys: ['↑', '←', '↓', '→'], pad: false },
    { ...aside, keys: ['왼스틱'], pad: true },
    { ...aside, keys: ['왼스틱'], pad: true },
  ]);
  await shot(page, 'guide-aside', PARTY);
  const { selectedPart } = (await diag(page)).players[3];
  await tapPad(page, 1, 'x');
  await expect.poll(async () => (await diag(page)).players[3].selectedPart, { intervals: [20] }).not.toBe(selectedPart);
  await waitFrames(page);
  expect((await diag(page)).guide.hints[3], 'GD-2 방에서 안 보이는 바꾸기는 한 것이 아님').toMatchObject(aside);

  await setPad(page, 0, { connected: false });
  await waitHint(page, 2, null, 'GD-3 끊기면 안내가 없음');
  expect(hintSteps(await diag(page)), 'GD-3 끊긴 사람만').toEqual(['cycle', 'cycle', null, 'cycle']);
  await expect(page.locator('.name-tag.p3')).toHaveText('P3 연결 끊김');
  await setPad(page, 3, { connected: true });
  const { placementCount } = await diag(page);
  await tapPad(page, 3, 'a');
  expect(await diag(page), 'GD-3 이어받은 A는 놓기가 아님').toMatchObject({ placementCount, party: [{}, {}, { devices: ['pad3'] }, {}] });
  await waitHint(page, 2, 'cycle', 'GD-3 이어받으면 하던 단계');

  await Promise.all([walkMeters(page, 'KeyD', 0.4), walkMeters(page, 'ArrowRight', 1.05, 1), walkPad(page, 3, 2, [[-3.4, 2.8]]), walkPad(page, 1, 3, [[0, 0.8]])]);
  await expect.poll(async () => (await diag(page)).guide.hints.map((h) => h?.keys), { message: 'GD-3 빈 곳에 오면 모두 바꾸기', intervals: [20] }).toEqual([['R'], [';'], ['X'], ['X']]);
  expect(await page.locator('.name-tag.p2 kbd').evaluate((e) => parseFloat(getComputedStyle(e).fontSize)), 'GD-9 기호 키').toBeGreaterThanOrEqual(24);

  const turns: [string, string, [string, string, 'x' | 'lb' | 'y']][] = [
    ['rotate', '돌리기', ['KeyR', 'Semicolon', 'x']],
    ['freeze', '몸 굳히기', ['KeyQ', 'Comma', 'lb']],
    ['pose', '자세 바꾸기', ['KeyC', 'Quote', 'y']],
  ];
  for (const [step, text, [left, right, button]] of turns) {
    await page.keyboard.press(left);
    await page.keyboard.press(right);
    await tapTogether(page, [[3, button], [1, button]]);
    await expect.poll(async () => (await diag(page)).guide.hints.map((h) => h?.text), { message: `GD-3 모두 ${step}`, intervals: [20] }).toEqual(Array(4).fill(text));
  }
  await shot(page, 'guide-frozen', PARTY);
  const frozen = await diag(page);
  expect(frozen.players.map((p) => p.frozen), 'GD-3 모두 기둥').toEqual(Array(4).fill('pillar'));
  const cells = (d: Diag) => d.players.map((_, i) => d.layout.bodies.find((b) => b.player === i)).map((b) => [b?.gx ?? NaN, b?.gz ?? NaN]);
  const stands = (d: Diag) => d.players.map(({ position: { x, z } }) => [x * 4, z * 4]);
  expect(stands(frozen), 'PO-8 굳으면 사람도 그 칸으로').toEqual(cells(frozen));
  expect(frozen.guide.hints.map((h) => h?.keys), 'PO-10 자세 바꾸기는 부품 바꾸기 키 하나').toEqual([['R'], [';'], ['X'], ['X']]);
  await expectTags(page, [0, 1, 2, 3], '굳은 몸의 안내');
  await page.keyboard.press('KeyR');
  await page.keyboard.press('Semicolon');
  await tapTogether(page, [[3, 'x'], [1, 'x']]);
  await expect.poll(async () => (await diag(page)).guide.hints.map((h) => [h?.text, h?.keys]), { message: 'PO-10 바꾸면 풀기, 키는 언제나 하나', intervals: [20], timeout: 1_000 }).toEqual([['C'], ["'"], ['Y'], ['Y']].map((keys) => ['풀기', keys]));
  const swapped = await diag(page);
  expect(swapped.players.map((p) => p.frozen), 'PO-10 모두 다음 자세인 경사').toEqual(Array(4).fill('slope'));
  expect(cells(swapped).map(([gx, gz], i) => [gx - cells(frozen)[i][0], gz - cells(frozen)[i][1]]), 'PO-8 탁자에 막힌 P4만 한 칸 비켜 앉음').toEqual([[0, 0], [0, 0], [0, 0], [0, 1]]);
  expect(stands(swapped), 'PO-8 사람도 몸을 따라감').toEqual(cells(swapped));
  await tapPad(page, 3, 'y');
  await waitHint(page, 2, 'run', 'GD-3 부품과 굳은 몸이 6개를 넘어 작동');
  expect((await diag(page)).guide.hints[2], 'GD-3').toEqual({ step: 'run', text: '길게: 작동!', keys: ['Start'], pad: true });
  await shot(page, 'guide-run', PARTY);

  await page.keyboard.press('KeyC');
  await page.keyboard.press('Quote');
  await tapPad(page, 1, 'y');
  await expect.poll(async () => (await diag(page)).players.map((p) => p.frozen), { message: 'GD-3 그려진 키를 누르면 풀림', intervals: [20] }).toEqual([null, null, null, null]);
  await page.keyboard.press('KeyC');
  await expect.poll(async () => (await diag(page)).players[0].frozen, { message: 'PO-8 다시 굳으면 마지막 자세', intervals: [20] }).toBe('slope');
  expect(hintSteps(await diag(page))[0], 'GD-3 한 번 풀어 봤으면 다시 굳어도 작동').toBe('run');
  await waitFrames(page);
  await page.keyboard.press('KeyC');
  await expect.poll(async () => (await diag(page)).players[0].frozen, { intervals: [20] }).toBeNull();
  const sharing = await diag(page);
  expect([sharing.players[0].selectedPart, sharing.players[1].selectedPart, sharing.budgetLeft.ramp], 'P1과 P2가 하나 남은 경사로를 고름').toEqual(['ramp', 'ramp', 1]);
  await walkUntilGhost(page, 'KeyD', 'place');
  await page.keyboard.press('KeyF');
  await waitHint(page, 1, 'cycle', 'GD-2 남이 놓아서 고른 부품이 떨어지면 다시 바꾸기');
  expect((await diag(page)).guide.hints[1], 'GD-2 떨어진 부품은 걸어서 풀리지 않으므로 바꾸기 키').toMatchObject({ text: '부품 바꾸기', keys: [';'] });
  await page.keyboard.press('Semicolon');
  await waitHint(page, 1, 'run', 'GD-2 바꾸면 하던 단계');
  await Promise.all([walkKeys(page, 0, [[-0.6, 2.4]]), walkPad(page, 3, 2, [[-0.6, 2.4]]), walkPad(page, 1, 3, [[-0.6, 2.4]])]);
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.art.characters[1].head?.x ?? Infinity) < (window.__THREE_GAME_DIAGNOSTICS__?.art.characters[0].head?.x ?? 0) + 40);
  await page.keyboard.up('ArrowLeft');
  await waitFrames(page, 4);
  await expectApart(page, '한 자리에 모인 네 명');
  await shot(page, 'guide-crowd', PARTY);
  await page.keyboard.down('KeyS');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.art.characters[0].head?.y ?? 0) > (window.__THREE_GAME_DIAGNOSTICS__?.art.characters[1].head?.y ?? Infinity) + 8);
  await page.keyboard.up('KeyS');
  await waitFrames(page, 4);
  expect((await boxOf(page, '.name-tag.p1')).y, 'GD-8 뒤에 섰던 P1이 P2보다 조금 앞으로 나와도 쌓은 순서는 그대로').toBeLessThan((await boxOf(page, '.name-tag.p2')).y);
  await Promise.all([walkKeys(page, 0, [[-3.4, 0], [-3.4, -3.2], [-4.6, -3.6]]), walkPad(page, 3, 2, [[-3.4, 0], [-3.4, -3.2], [-4.2, -3.6]]), walkPad(page, 1, 3, [[-3.4, 0], [-3.4, -3.2], [-4.6, -3.2]])]);
  await waitFrames(page, 4);
  await expectApart(page, '시간 상자 앞의 구석');
  await shot(page, 'guide-corner', PARTY);

  await setPad(page, 1, { buttons: { start: true } });
  await waitPhase(page, 'action');
  await setPad(page, 1, { buttons: { start: false } });
  const watching = await diag(page);
  expect(watching.guide.path, 'GD-5 작동하면 점도 없음').toBeNull();
  await page.keyboard.down('ArrowDown');
  await Promise.all([walkKeys(page, 0, [[-1.2, 2.2]]), walkPad(page, 3, 2, [[0.4, 2.2]]), walkPad(page, 1, 3, [[2, 2.2]]), page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.run?.tick ?? 0) > 60)]);
  await page.keyboard.up('ArrowDown');
  const steps = (await diag(page)).players.map(({ position: { x, z } }, i) => Math.hypot(x - watching.players[i].position.x, z - watching.players[i].position.z));
  expect(Math.min(...steps), `GD-10 네 명이 모두 걸음 ${JSON.stringify(steps)}`).toBeGreaterThan(0.5);
  const calls = Math.max(...(await runLog(page)).filter((s) => s.phase === 'action').map((s) => s.calls));
  expect(calls, 'GD-10 첫 작동').toBeLessThanOrEqual(300);
  await setSpeed(page, 8);
  await waitPhase(page, 'result');
  await page.keyboard.press('Space');
  await waitPhase(page, 'repair');
  await waitFrames(page);
  expect(hintSteps(await diag(page)), 'GD-2 손으로 작동해 봤으면 수리에서 작동이 나오지 않음').toEqual([null, null, null, null]);
  expect(errors).toEqual([]);
});

test('GD-4~GD-7·GD-9 혼자 시작해 시간이 다 된 작동을 수리하고, 한 번 끼어든 뒤에는 안내가 나오지 않는다', async ({ page }) => {
  test.setTimeout(23_000);
  const errors = collectErrors(page);
  await installPads(page);
  await openGame(page);
  await setPad(page, 0, { connected: true });
  await enterBuild(page, 1);
  await waitFrames(page);
  const keys = async () => (await diag(page)).guide.hints[0]?.keys;
  expect(await keys(), 'GD-4 처음에는 키보드').toEqual(['W', 'A', 'S', 'D']);
  await expect(page.locator('.name-tag:not([hidden])'), 'GD-4 혼자면 이름표가 없음').toHaveCount(0);
  await expect(page.locator('.head-tag:not([hidden]) .guide'), 'GD-4').toHaveCount(1);
  await settleCamera(page);
  await shot(page, 'guide-solo', PARTY);
  for (const selector of ['.guide', '.guide kbd']) await expectContrast(page, `.head-tag:not([hidden]) ${selector}`, 4.5);
  expect(await page.locator('.guide kbd').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize)), 'GD-9 키 글자 크기').toBeGreaterThanOrEqual(16);
  await setPad(page, 0, { stick: [0.5, 0] });
  await expect.poll(keys, { message: 'GD-4 스틱을 움직이면 패드', intervals: [20] }).toEqual(['왼스틱']);
  await setPad(page, 0, { stick: [0, 0] });
  await page.keyboard.press('KeyE');
  await expect.poll(keys, { message: 'GD-4 키보드를 누르면 키보드', intervals: [20] }).toEqual(['W', 'A', 'S', 'D']);
  await tapPad(page, 0, 'lb');
  await expect.poll(keys, { message: 'GD-4 다시 패드', intervals: [20] }).toEqual(['왼스틱']);
  await setPad(page, 0, { connected: false });
  await expect.poll(keys, { message: 'GD-4 패드를 끊으면 키보드', intervals: [20] }).toEqual(['W', 'A', 'S', 'D']);

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setReducedMotion(true));
  await waitFrames(page);
  expect(await ghostTravel(page, 300), 'GD-5 줄인 움직임').toBeLessThan(0.01);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setReducedMotion(false));

  const text = async () => (await diag(page)).guide.hints[0]?.text;
  await page.keyboard.down('KeyA');
  await waitGhost(page, 'reject');
  await waitHint(page, 0, 'place', 'GD-3 걸으면 놓기');
  await waitFrames(page, 24);
  expect(await text(), 'GD-2 걷는 동안에는 빨간 고스트여도 놓기').toBe('놓기');
  await page.keyboard.press('KeyF');
  await expect.poll(text, { message: 'GD-2 걷는 중이어도 거절되면 빈 곳으로', intervals: [20] }).toBe('빈 곳으로');
  await page.keyboard.up('KeyA');
  await walkUntilGhost(page, 'KeyD', 'place');
  await expect.poll(text, { message: 'GD-2 빈 곳에 오면 다시 놓기', intervals: [20] }).toBe('놓기');
  await page.keyboard.press('KeyF');
  await waitHint(page, 0, 'cycle', 'GD-2 놓으면 바꾸기');
  await walkMeters(page, 'KeyD', 1.7);
  await page.keyboard.press('KeyR');
  await waitHint(page, 0, 'freeze', 'GD-2 바꾸면 몸 굳히기. 아까 돌려 봤으니 돌리기는 건너뜀');
  const open = await diag(page);
  const { x, z } = open.players[0].position;
  await loadLayout(page, { placements: [{ id: 1, kind: 'ramp', gx: Math.round(x * 4), gz: Math.round(z * 4), yMm: 0, rot: 0 }], bodies: [] });
  await expect.poll(text, { message: 'GD-2 부품과 겹쳐서 굳을 수 없으면 빈 곳으로', intervals: [20] }).toBe('빈 곳으로');
  await loadLayout(page, open.layout);
  await expect.poll(text, { message: 'GD-2 굳을 수 있으면 몸 굳히기', intervals: [20] }).toBe('몸 굳히기');
  await page.keyboard.press('KeyC');
  await waitHint(page, 0, 'pose', 'GD-2 굳으면 자세 바꾸기');
  expect(await poseNames(page), 'PO-9 혼자 할 때도 자세 이름이 글자 판 위에').toEqual(['기둥 몸', null, null, null]);
  await page.keyboard.press('KeyR');
  await waitHint(page, 0, 'release', 'GD-2 바꾸면 풀기');
  await page.keyboard.press('KeyC');
  await waitHint(page, 0, null, 'GD-2 하나만 놓았고 시간이 남았으면 작동은 아직');
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(59));
  await waitHint(page, 0, 'run', 'GD-2 60초 안쪽이면 작동');

  await startRun(page, { placements: [], bodies: [] }, 8);
  await waitPhase(page, 'result');
  await expectNoGuide(page, '결과');
  await page.keyboard.press('Space');
  await waitPhase(page, 'repair');
  await waitFrames(page);
  expect((await diag(page)).guide, 'GD-7 수리에서는 안 한 단계만. 시간이 다 된 작동은 한 것이 아님').toMatchObject({ hints: [{ step: 'run' }], path: null, ghost: null });

  await startRun(page, rescue('puff'), 8);
  await waitLastChance(page);
  await waitHint(page, 0, 'mark', 'GD-6 멀면 빨간 표시로');
  await expect(page.locator('.banner.visible')).toHaveCount(0);
  await waitFrames(page, 12);
  await expectApart(page, '마지막 기회');
  await shot(page, 'guide-chance', PARTY);
  await walkKeys(page, 0, [[-1.9, 1], [-1.9, -1.81], [-0.55, -1.81]]);
  await waitHint(page, 0, 'puff', 'GD-6 곁이면 입김');
  expect((await diag(page)).guide.hints[0], 'GD-6').toEqual({ step: 'puff', text: '입김!', keys: ['F'], pad: false });
  await page.keyboard.press('KeyC');
  await waitHint(page, 0, null, 'GD-6 입김이든 점프든 쓰면 사라짐');
  await setSpeed(page, 8);
  await waitPhase(page, 'result');
  expect((await diag(page)).run, 'GD-6 점프로는 못 살림').toMatchObject({ success: false, nudges: [{ kind: 'stomp' }] });
  await page.keyboard.press('KeyF');
  await waitPhase(page, 'replay');
  const replay = await sampleDiag(page, 400, 40);
  for (const { d } of replay) expect([d.guide.hints[0], d.guide.path], 'GD-6 리플레이').toEqual([null, null]);
  await page.keyboard.press('Space');
  await waitPhase(page, 'result');
  await page.keyboard.press('Space');
  await waitPhase(page, 'repair');
  await startRun(page, rescue('puff'), 8);
  await waitLastChance(page);
  await waitFrames(page);
  await expectNoGuide(page, '이미 끼어든 사람의 다음 작동');
  await hold(page, ['Space'], 800);
  await waitPhase(page, 'result');
  await page.locator('[data-act="skip"]').click();
  await waitPhase(page, 'goal');
  await expectNoGuide(page, '둘째 목표 카드');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  await waitFrames(page, 4);
  await expectNoGuide(page, '둘째 목표의 빌드');
  expect(errors).toEqual([]);
});

test('HD-3 네 명이 공이 가는 길에 줄지어 굳으면 사람 도미노가 되어 차례로 넘어진다', async ({ page }) => {
  test.setTimeout(15_000);
  const errors = collectErrors(page);
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left', 'kb-right', 'pad0', 'pad1']);
  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  const row: Layout = { placements: [], bodies: [0, 1, 2, 3].map((player) => ({ player, pose: 'pillar' as const, gx: -8 + player * 4, gz: -8, yMm: 0, rot: 0 })) };
  await startRun(page, row, 1);
  const mouths = await page.waitForFunction(() => {
    const d = window.__THREE_GAME_DIAGNOSTICS__;
    return (d?.run?.chain.length ?? 0) >= 3 && d?.art.characters.map((c) => c.mouth);
  });
  const [first, second, , last] = (await mouths.jsonValue()) || [];
  expect([first, second, last], 'HD-2 넘어지는 사람만 입이 동그래짐').toEqual(['round', 'round', 'line']);
  await shot(page, 'human-domino', PARTY);
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.run?.chain.length ?? 0) >= 4);
  expect((await diag(page)).run?.chain, 'HD-3 앞사람부터 차례로').toEqual([1, 2, 3, 4].map((n) => `P${n} 기둥 몸`));
  await setSpeed(page, 8);
  await waitPhase(page, 'result');
  const ended = await diag(page);
  expectSameRun(ended, simulate(await loadRapier(), GOALS[0], row), 'HD-3 화면과 Node의 결과가 같음');
  expect(ended.art.characters.map((c) => c.mouth), 'HD-2 결과 화면에서는 넘어져 있어도 실망').toEqual(Array(4).fill('sad'));
  await shot(page, 'human-domino-end', PARTY);
  expect(errors).toEqual([]);
});

test('PO-9 네 명이 저마다 제 키로 굳어서 자세를 바꾸고, 돌고, 푼다', async ({ page }) => {
  test.setTimeout(20_000);
  const errors = collectErrors(page);
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left', 'kb-right', 'pad0', 'pad1']);
  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  await settleCamera(page);
  const start = await diag(page);
  const bodies = async () => (await diag(page)).layout.bodies.sort((a, b) => a.player - b.player);
  await everyone(page, 'freeze');
  const first = await bodies();
  const stands = first.map(({ player, gx, gz, rot, yMm }) => ({ player, gx, gz, rot, yMm }));
  expect(stands.map(({ player, gx, gz }) => [player, gx * 0.25, gz * 0.25]), 'PO-9 선 자리에서 굳음').toEqual(start.players.map(({ position: { x, z } }, i) => [i, x, z]));
  const all = (pose: PoseKind, turn = 0) => stands.map((s) => ({ ...s, pose, rot: (s.rot + turn + 24) % 24 }));
  expect(first, 'PO-9 처음은 기둥').toEqual(all('pillar'));
  expect(await poseNames(page)).toEqual(Array(4).fill(POSES.pillar.label));
  for (const pose of ['slope', 'bumper', 'curl'] as const) {
    await everyone(page, 'cycle');
    expect(await bodies(), `PO-9 ${pose}`).toEqual(all(pose));
    expect(await poseNames(page), `PO-9 ${pose} 이름`).toEqual(Array(4).fill(POSES[pose].label));
    if (pose === 'bumper') await shot(page, 'pose-names', PARTY);
  }
  for (const [move, turn] of [['right', 1], ['left', 0], ['left', -1]] as const) {
    await everyone(page, move);
    expect(await bodies(), `PO-9 ${turn * 15}°`).toEqual(all('curl', turn));
  }
  const turned = await diag(page);
  for (const [i, { rot }] of all('curl', -1).entries()) await expect(page.locator(`.player-card.p${i + 1} .meta`), 'PO-9 카드에 자세와 몸의 각도').toHaveText(`회전 ${rot * 15}° · ${POSES.curl.icon} 공 몸으로 굳음`);
  await page.keyboard.press('KeyF');
  await page.keyboard.press('Slash');
  await tapTogether(page, [[0, 'a'], [1, 'a']]);
  await Promise.all([setPad(page, 0, { stick: [0, -1] }), setPad(page, 1, { stick: [0, -1] }), hold(page, ['KeyW', 'ArrowUp'], 250)]);
  await Promise.all([0, 1].map((pad) => setPad(page, pad, { stick: [0, 0] })));
  const stuck = await diag(page);
  expect([stuck.layout, stuck.players], 'PO-9 굳은 동안에는 걷거나 놓지 못함').toEqual([turned.layout, turned.players]);
  expect(stuck.players.map((p) => [p.selectedPart, p.rot]), 'PO-9 고른 부품과 각도는 그대로').toEqual(start.players.map((p) => [p.selectedPart, p.rot]));
  await everyone(page, 'freeze');
  await waitFrames(page);
  const free = await diag(page);
  expect(free.layout, 'PO-9 한 번에 풀림').toEqual({ ...start.layout, bodies: [] });
  expect(await poseNames(page), 'PO-9 풀면 이름도 사라짐').toEqual([null, null, null, null]);
  free.players.forEach(({ position: { x, z }, ghost }, i) => {
    const a = ((stands[i].rot - 1) * Math.PI) / 12;
    expect([ghost?.gx, ghost?.gz], `PO-9 P${i + 1}은 돌아선 쪽을 봄`).toEqual([Math.round((x + Math.cos(a) * 0.9) * 4), Math.round((z - Math.sin(a) * 0.9) * 4)]);
  });
  expect(free.session?.goals[0].freezes, 'PO-9 걷다가 굳은 것만 셈').toBe(4);
  await everyone(page, 'freeze');
  expect(await bodies(), 'PO-8 다시 굳으면 마지막 자세와 각도').toEqual(all('curl', -1));
  expect((await diag(page)).session?.goals[0].freezes).toBe(8);

  const behind = { player: 0, pose: 'bumper', gx: -10, gz: 11, yMm: 0, rot: 0 } as const;
  const front = { player: 2, pose: 'curl', gx: -8, gz: 14, yMm: 0, rot: 0 } as const;
  await loadLayout(page, { placements: [], bodies: [behind, front] });
  await expect(page.locator('.popup')).toHaveCount(0);
  await page.keyboard.press('KeyR');
  await expect(page.locator('.popup.p1')).toHaveText(POSES.curl.label);
  const watching = page.evaluate(
    () =>
      new Promise<{ plate: number; gap: number }[]>((resolve) => {
        const seen: { plate: number; gap: number }[] = [];
        const step = () => {
          const name = document.querySelector('.popup.p1')?.getBoundingClientRect();
          const plate = document.querySelector('.head-tag.p1')?.getBoundingClientRect();
          if (!name || !plate) return resolve(seen);
          seen.push({ plate: plate.top, gap: plate.top - name.bottom });
          requestAnimationFrame(step);
        };
        step();
      }),
  );
  await tapPad(page, 0, 'x');
  expect(await bodies()).toEqual([{ ...behind, pose: 'curl' }, { ...front, pose: 'pillar' }]);
  const seen = await watching;
  const plates = seen.map((s) => s.plate);
  expect(plates[0] - Math.min(...plates), 'PO-9 앞에서 웅크렸던 P3이 일어서며 P1의 글자 판을 밀어 올림').toBeGreaterThan(20);
  expect(Math.min(...seen.map((s) => s.gap)), 'PO-9 떠 있는 자세 이름도 함께 올라가서 제 글자 판과 겹치지 않음').toBeGreaterThanOrEqual(0);
  expect(errors).toEqual([]);
});

function mouthsByTick(R: Rapier, layout: Layout): { pushed: number; mouths: string[][]; end: RunOutcome } {
  const sim = new RunSim(R, GOALS[0], layout);
  const people = sim.entities.filter((e) => e.role === 'body').sort((a, b) => (a.player ?? 0) - (b.player ?? 0));
  const homes = people.map((e) => sim.entityPosition(e));
  const mouths = [people.map(() => 'line')];
  while (!sim.finished) {
    sim.step();
    mouths[sim.tick] = people.map((e, i) => {
      const at = sim.entityPosition(e);
      const { x, z } = e.bodies[0].body.rotation();
      const moved = Math.hypot(at.x - homes[i].x, at.y - homes[i].y, at.z - homes[i].z);
      const tilted = 1 - 2 * (x * x + z * z) < Math.cos(Math.PI / 18);
      return sim.tick - e.lastPush < 18 || (e.kind === 'curl' ? moved > 0.06 : tilted) ? 'round' : 'line';
    });
  }
  return { pushed: mouths.findIndex((m) => m.some((mouth, i) => mouth === 'round' && people[i].pushes > 0)), mouths, end: sim.outcome as RunOutcome };
}

async function pauseAt(page: Page, tick: number): Promise<void> {
  await page.waitForFunction((t) => {
    const left = t - (window.__THREE_GAME_DIAGNOSTICS__?.run?.tick ?? 0);
    if (left < 40) window.__THREE_GAME_TEST_HOOKS__?.setTimeScale(1);
    if (left <= 0) window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(true);
    return left <= 0;
  }, tick);
}

async function goOn(page: Page, timeScale: number): Promise<void> {
  await setSpeed(page, timeScale);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(false));
}

test('PO-6·PO-12 네 자세가 차례로 이어지는 작동은 화면과 Node가 같고, 구르거나 쳐 내는 동안만 입이 동그랗다', async ({ page }) => {
  test.setTimeout(25_000);
  const errors = collectErrors(page);
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left', 'kb-right', 'pad0', 'pad1']);
  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  const mouths = async () => (await diag(page)).art.characters.map((c) => c.mouth);
  await loadLayout(page, POSE_ROW);
  await expect.poll(mouths).toEqual(Array(4).fill('line'));
  await settleCamera(page);
  await closeup(page, `${PARTY}/poses-four.png`, [0, 1, 2, 3], 1500, 640);

  const R = await loadRapier();
  const bump = mouthsByTick(R, BELLY_BUMP);
  await startRun(page, BELLY_BUMP, 8);
  await pauseAt(page, bump.pushed + 2);
  const [bumping] = (await diag(page)).art.characters;
  expect(bumping.mouth, 'PO-12 쳐 내는 동안').toBe('round');
  expect(bumping.lean, 'PO-12 공이 들어온 쪽으로 배를 내밂').toBeGreaterThan(0.1);
  await closeup(page, `${PARTY}/pose-bumper.png`, [0], 900, 640);
  await goOn(page, 8);
  await waitPhase(page, 'result');
  expectSameRun(await diag(page), bump.end, 'PO-6 배치기');
  await page.keyboard.press('Space');
  await waitPhase(page, 'repair');

  const four = mouthsByTick(R, FOUR_POSES);
  await page.evaluate(() => {
    const seen: [number, string[]][] = [];
    (window as unknown as { __mouths: typeof seen }).__mouths = seen;
    const step = () => {
      const d = window.__THREE_GAME_DIAGNOSTICS__;
      if (d?.phase === 'action' && d.run) seen.push([d.run.tick, d.art.characters.map((c) => c.mouth ?? '')]);
      requestAnimationFrame(step);
    };
    step();
  });
  await startRun(page, FOUR_POSES, 8);
  await pauseAt(page, four.pushed + 2);
  await closeup(page, `${PARTY}/pose-ball.png`, [0, 1], 900, 640);
  await goOn(page, 4);
  await waitPhase(page, 'result');
  expectSameRun(await diag(page), four.end, 'PO-6 네 자세');
  const seen = await page.evaluate(() => (window as unknown as { __mouths: [number, string[]][] }).__mouths);
  expect(new Set(seen.map(([tick]) => tick)).size).toBeGreaterThan(60);
  for (const [tick, shown] of seen) expect(shown, `PO-12 ${tick}틱의 네 표정`).toEqual(four.mouths[tick]);
  expect(FOUR_POSES.bodies.map((_, i) => new Set(seen.map(([, m]) => m[i])).size), 'PO-12 구른 공 몸과 쳐 낸 배치기만 표정이 바뀜(기둥은 3° 기울고 맒)').toEqual([2, 2, 1, 1]);
  expect(errors).toEqual([]);
});

test('PT-9~PT-12 네 명이 참가해서 한 판을 끝까지 하고 바로 다시 시작한다', async ({ page }) => {
  test.setTimeout(40_000);
  const errors = collectErrors(page);
  await recordRuns(page);
  await installPads(page);
  await openGame(page);

  const opened = await diag(page);
  const card = await boxOf(page, '.title-card');
  expect(opened.camera.mode, 'PT-9 카메라').toBe('title');
  expect(opened.camera.roomBounds.maxX, 'PT-9 방이 카드 왼쪽에 들어옴').toBeLessThan(card.x);
  expect(await page.locator('.title-card').evaluate((e) => e.scrollHeight - e.clientHeight), 'PT-9 스크롤 없음').toBeLessThanOrEqual(0);
  expect(opened.art.characters.map((c) => [c.visible, c.mood]), 'PT-9 네 캐릭터').toEqual(Array(4).fill([true, 'idle']));
  const xs = opened.art.characters.map((c) => c.head?.x ?? 0);
  for (const i of [1, 2, 3]) expect(xs[i] - xs[i - 1], `PT-9 P${i}-P${i + 1} 간격`).toBeGreaterThanOrEqual(60);
  expect(xs[3], 'PT-9 카드에 가리지 않음').toBeLessThan(card.x);
  await expectTags(page, [], '아무도 없는 시작 화면');
  await expect(page.locator('.slot')).toHaveText(['F/패드 A 참가', '빈자리', '빈자리', '빈자리']);
  await expectContrast(page, '.slot', 4.5);

  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.art.characters[0].mood === 'cheer', undefined, { timeout: 1000 });
  const hop = await sampleDiag(page, 800, 40);
  expect(Math.max(...hop.map((s) => s.d.art.characters[0].lift)), 'PT-10 참가 점프').toBeGreaterThanOrEqual(0.15);
  expect(new Set(hop.flatMap((s) => s.d.art.characters.slice(1).map((c) => c.mood))), 'PT-10 다른 캐릭터는 가만히').toEqual(new Set(['idle']));
  await expectTags(page, [0], '한 명인 시작 화면');
  await joinParty(page, ['pad3', 'kb-right', 'pad1']);
  const first: DeviceId[] = ['kb-left', 'pad3', 'kb-right', 'pad1'];
  expect(partyOf(await diag(page)), 'PT-10 누른 순서대로 번호').toEqual(first);
  await expect(page.locator('.slot')).toHaveText(['P1 키보드 왼쪽', 'P2 패드 4', 'P3 키보드 오른쪽', 'P4 패드 2']);
  await expect(page.locator('.title-hint')).toContainText('자리가 다 찼어요');
  await expectContrast(page, '.slot', 4.5);
  await expectContrast(page, '.title-hint', 4.5);
  await expectTags(page, [0, 1, 2, 3], '네 명인 시작 화면');
  await shot(page, 'title-joined', PARTY);

  await setPad(page, 0, { buttons: { a: true, start: true } });
  await waitFrames(page, 4);
  await setPad(page, 0, { buttons: { a: false, start: false } });
  expect(await diag(page), 'PT-10 다섯째 기기는 거부').toMatchObject({ phase: 'title', gamepads: 3 });
  expect(partyOf(await diag(page)), 'PT-10 다섯째 기기는 거부').toEqual(first);
  await tapPad(page, 3, 'x');
  expect(partyOf(await diag(page)), 'PT-10 나가면 번호가 당겨짐').toEqual(['kb-left', 'kb-right', 'pad1']);
  await joinParty(page, ['pad3']);
  const party = ['kb-left', 'kb-right', 'pad1', 'pad3'];
  expect(partyOf(await diag(page)), 'PT-10 다시 참가').toEqual(party);

  await page.keyboard.down('KeyF');
  await tapPad(page, 1, 'start');
  await waitPhase(page, 'goal');
  await expect(page.locator('.goal-card .footer')).toContainText('R · ; · X: 참가 화면으로');
  await tapPad(page, 3, 'x');
  expect(await diag(page), 'PT-10 첫 목표 카드에서 돌아가기').toMatchObject({ phase: 'title' });
  expect(partyOf(await diag(page)), 'PT-10 돌아와도 명단 유지').toEqual(party);
  await tapPad(page, 1, 'start');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Enter');
  await waitPhase(page, 'build');
  await waitFrames(page, 10);
  expect(await diag(page), 'PT-11 누른 채로 시작한 F').toMatchObject({ mode: 4, placementCount: 0 });
  await expectFreshGuide(page, '카드에서 돌아온 뒤의 첫 빌드');
  await page.keyboard.up('KeyF');
  await expect(page.locator('.timer-box small')).toHaveText('Space · Enter · Start 길게: 작동!');

  await setPad(page, 0, { connected: false });
  await expect.poll(async () => (await diag(page)).gamepads, { intervals: [30] }).toBe(2);
  const starts = (await diag(page)).players.map((p) => p.position);
  for (const key of ['KeyW', 'ArrowRight']) await page.keyboard.down(key);
  for (const pad of [1, 3]) await setPad(page, pad, { stick: [0, -1] });
  await page.waitForFunction(
    (from) => window.__THREE_GAME_DIAGNOSTICS__?.players.every((p, i) => Math.hypot(p.position.x - from[i].x, p.position.z - from[i].z) > 0.3),
    starts,
    { timeout: 2000 },
  );
  for (const key of ['KeyW', 'ArrowRight']) await page.keyboard.up(key);
  for (const pad of [1, 3]) await setPad(page, pad, { stick: [0, 0] });
  await expect(page.locator('.player-card.p3 .part')).toContainText('경사로');
  for (let i = 0; i < 2; i++) await tapPad(page, 1, 'x');
  await expect(page.locator('.player-card.p3 .part'), 'PT-11 패드로 부품 바꾸기').toContainText('책');
  await page.keyboard.press('KeyF');
  await page.keyboard.press('Slash');
  for (const pad of [1, 3]) await tapPad(page, pad, 'a');
  await expect.poll(async () => (await diag(page)).placementCount, { message: 'PT-11 각자 놓기', intervals: [30] }).toBe(4);
  await settleCamera(page);
  await expectTags(page, [0, 1, 2, 3], '빌드');
  await shot(page, 'build-4p', PARTY);
  await page.keyboard.press('KeyC');
  await page.keyboard.press('Quote');
  for (const pad of [1, 3]) await tapPad(page, pad, 'y');
  const frozen = await diag(page);
  expect(frozen.layout.bodies.map((b) => b.player).sort(), 'PT-11 각자 굳기').toEqual([0, 1, 2, 3]);
  await expectCardsClear(page, frozen);
  await expectTags(page, [0, 1, 2, 3], '굳은 몸');
  await shot(page, 'frozen-4p', PARTY);

  await loadLayout(page, FOUR_BODIES);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setTimeScale(8));
  await setPad(page, 1, { buttons: { start: true } });
  await waitPhase(page, 'action');
  await setPad(page, 1, { buttons: { start: false } });
  await expectTags(page, [0, 1, 2, 3], '작동');
  await waitPhase(page, 'result');
  const bodies = await diag(page);
  const node = simulate(await loadRapier(), GOALS[0], FOUR_BODIES);
  expect(bodies.run, 'PT-12 굳은 몸 4개 작동').toMatchObject({ success: true, hash: node.hash });
  await expectTags(page, [0, 1, 2, 3], '굳은 몸의 결과');

  await tapPad(page, 3, 'start');
  await waitPhase(page, 'goal');
  await expect(page.locator('.goal-card .footer')).not.toContainText('참가 화면으로');
  await tapPad(page, 1, 'x');
  await waitFrames(page, 4);
  expect(await diag(page), 'PT-10 둘째 목표 카드에서는 그대로').toMatchObject({ phase: 'goal', goalIndex: 1 });
  const playGoal = async (goal: string) => {
    await tapPad(page, 1, 'start');
    await waitPhase(page, 'build');
    await loadLayout(page, solution(goal));
    await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0));
    await waitPhase(page, 'result');
  };
  await playGoal('wake_grandpa');
  const cheering = await diag(page);
  expect(cheering.art.characters.map((c) => [c.visible, c.mood]), 'PT-12 구경하던 네 명').toEqual(Array(4).fill([true, 'cheer']));
  await expectResultView(page);
  await expectTags(page, [0, 1, 2, 3], '결과');
  await shot(page, 'result-4p', PARTY);
  await page.keyboard.press('Enter');
  await waitPhase(page, 'goal');
  await tapPad(page, 1, 'start');
  await waitPhase(page, 'build');
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0));
  await waitPhase(page, 'result');
  const failed = await diag(page);
  expect(failed.run?.success, 'PT-12 네 명의 실패').toBe(false);
  expect(failed.art.characters.map((c) => [c.visible, c.mood]), 'PT-12 네 명의 실패').toEqual(Array(4).fill([true, 'slump']));
  await tapPad(page, 3, 'start');
  await waitPhase(page, 'repair');
  await settleCamera(page);
  await expect(page.locator('.player-card'), 'PT-12 수리 단계의 카드').toHaveCount(4);
  await expectTags(page, [0, 1, 2, 3], '수리');
  await loadLayout(page, solution('tv_on'));
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0));
  await waitPhase(page, 'result');
  await page.keyboard.press('Space');
  await waitPhase(page, 'summary');
  await expectTags(page, [], '요약');
  await expectNoGuide(page, '요약');

  await setPad(page, 3, { buttons: { start: true } });
  await waitPhase(page, 'title');
  await waitFrames(page, 20);
  const back = await diag(page);
  expect(back.phase, 'PT-12 누르고 있는 Start로는 시작하지 않음').toBe('title');
  expect(partyOf(back), 'PT-12 명단 유지').toEqual(party);
  expect(back.art.characters.map((c) => c.mood), 'PT-12 돌아올 때는 뛰지 않음').toEqual(Array(4).fill('idle'));
  await setPad(page, 3, { buttons: { start: false } });
  await waitFrames(page);
  await tapPad(page, 3, 'start');
  expect(await diag(page), 'PT-12 한 판 더').toMatchObject({ phase: 'goal', mode: 4, goalIndex: 0 });
  await tapPad(page, 3, 'start');
  await waitPhase(page, 'build');
  await waitFrames(page);
  await expectFreshGuide(page, '새 판의 첫 빌드');

  const calls = Math.max(...(await runLog(page)).filter((s) => s.tick > 20).map((s) => s.calls));
  console.log(`PARTY_CALLS max=${calls}`);
  expect(calls, 'PT-17 4인 그리기').toBeLessThanOrEqual(300);
  expect(errors).toEqual([]);
});

test('PT-13·PT-14·PT-16 패드가 끊겨도 나머지는 계속하고, 다시 연결하면 이어진다', async ({ page }) => {
  test.setTimeout(20_000);
  const errors = collectErrors(page);
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left']);
  await page.getByRole('button', { name: '둘이 하기' }).click();
  await waitPhase(page, 'goal');
  const quick = await diag(page);
  expect(quick.mode, 'PT-16 빠른 시작').toBe(2);
  expect(partyOf(quick), 'PT-16 빠른 시작').toEqual(['kb-left+pad0', 'kb-right+pad1']);
  await page.keyboard.press('KeyR');
  await waitPhase(page, 'title');
  await waitFrames(page);
  expect(partyOf(await diag(page)), 'PT-16 돌아오면 쓴 기기만').toEqual(['kb-left', 'kb-right']);
  await page.keyboard.press('Semicolon');
  await joinParty(page, ['pad1', 'pad3']);
  expect(partyOf(await diag(page))).toEqual(['kb-left', 'pad1', 'pad3']);
  await setPad(page, 1, { connected: false });
  await expect.poll(async () => partyOf(await diag(page)), { message: 'PT-13 시작 화면에서 끊기면 빠짐', intervals: [30] }).toEqual(['kb-left', 'pad3']);
  await tapPad(page, 3, 'x');
  await joinParty(page, ['pad1', 'pad3']);

  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  await expect(page.locator('.timer-box small'), 'PT-14 키 안내').toHaveText('Space · Start 길게: 작동!');
  await expect(page.locator('.player-card.p2 b')).toHaveText('P2 · 패드 2');
  const height = (await boxOf(page, '.player-card.p2')).height;
  await page.keyboard.down('KeyD');
  for (const pad of [1, 3]) await setPad(page, pad, { stick: [0, -1] });
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.art.characters.slice(0, 3).every((c) => c.mood === 'walk'));
  await setPad(page, 1, { connected: false });
  await waitFrames(page);
  const lost = await diag(page);
  await waitFrames(page, 12);
  const later = await diag(page);
  const step = (i: number) => Math.hypot(later.players[i].position.x - lost.players[i].position.x, later.players[i].position.z - lost.players[i].position.z);
  expect(step(1), 'PT-13 끊긴 P2는 멈춤').toBe(0);
  for (const i of [0, 2]) expect(step(i), `PT-13 P${i + 1}은 계속 움직임`).toBeGreaterThan(0.1);
  expect(later.party.map((p) => p.connected), 'PT-13 연결 상태').toEqual([true, false, true]);
  await page.keyboard.up('KeyD');
  await setPad(page, 3, { stick: [0, 0] });
  await expect(page.locator('.player-card.p2 .meta')).toHaveText('연결 끊김 · 다시 연결하고 A');
  await expect(page.locator('.name-tag.p2')).toHaveText('P2 연결 끊김');
  expect(Math.abs((await boxOf(page, '.player-card.p2')).height - height), 'PT-13 카드 높이').toBeLessThanOrEqual(2);
  await expectTags(page, [0, 1, 2], '끊긴 빌드');
  await shot(page, 'pad-lost', PARTY);

  await setPad(page, 1, { buttons: { a: true } });
  await waitFrames(page, 6);
  expect(await diag(page), 'PT-13 누른 채 돌아온 A').toMatchObject({ placementCount: 0, party: [{}, { devices: ['pad1'], connected: true }, {}] });
  await setPad(page, 1, { buttons: { a: false } });
  await waitFrames(page);
  await setPad(page, 1, { connected: false });
  await waitFrames(page);
  await setPad(page, 0, { connected: true });
  await tapPad(page, 0, 'a');
  const taken = await diag(page);
  expect(taken, 'PT-13 다른 번호로 이어받기').toMatchObject({ placementCount: 0, party: [{}, { devices: ['pad0'], connected: true }, {}] });
  await setPad(page, 0, { stick: [0, -1] });
  await waitFrames(page, 12);
  await setPad(page, 0, { stick: [0, 0] });
  const from = taken.players[1].position;
  const to = (await diag(page)).players[1].position;
  expect(Math.hypot(to.x - from.x, to.z - from.z), 'PT-13 이어받은 패드로 이동').toBeGreaterThan(0.2);

  await loadLayout(page, solution('candle_out'));
  await page.evaluate(() => {
    window.__THREE_GAME_TEST_HOOKS__?.setTimeScale(3);
    window.__THREE_GAME_TEST_HOOKS__?.setBuildTimeLeft(0);
  });
  await waitPhase(page, 'action');
  await setPad(page, 0, { connected: false });
  await expect(page.locator('.name-tag.p2'), 'PT-13 작동 중 끊김').toHaveText('P2 연결 끊김');
  await waitPhase(page, 'result');
  const keys = page.locator('#screen-result [data-act="continue"] kbd');
  await expect(keys, 'PT-14 계속 버튼').toHaveText(['Space', 'Start']);
  await setPad(page, 1, { connected: true });
  await tapPad(page, 1, 'a');
  expect(await diag(page), 'PT-13 결과 화면에서 이어받아도 리플레이가 되지 않음').toMatchObject({ phase: 'result', party: [{}, { devices: ['pad1'], connected: true }, {}] });
  await tapPad(page, 1, 'a');
  await waitPhase(page, 'replay');
  expect(errors).toEqual([]);
});

test('IV-3·IV-10·IV-11 네 명이 작동 중에 걷고 개입하고, 리플레이로 똑같이 다시 본다', async ({ page }) => {
  test.setTimeout(30_000);
  const errors = collectErrors(page);
  await recordRuns(page);
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left', 'pad0', 'pad1', 'pad2']);
  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  const R = await loadRapier();
  const helpers = page.locator('.helper');

  const walked: Layout = { ...rescue('puff'), bodies: [{ player: 3, pose: 'pillar', gx: 6, gz: 12, yMm: 0, rot: 20 }] };
  const spots = (d: Diag) => d.players.map((p) => p.position);
  const standing = (d: Diag) => spots(d).slice(0, 3);
  const before = standing(await diag(page));
  await startRun(page, walked, 1);
  const lateJoin = async () => {
    await expect(helpers.nth(3)).toHaveText('P4굳음');
    expect((await diag(page)).players.map((p) => p.nudge), 'IV-11 멀리 있는 사람과 굳은 사람').toEqual(['far', 'far', 'far', 'frozen']);
    await tapTogether(page, [[1, 'a'], [2, 'a']]);
    await expect(page.locator('.popup', { hasText: '연쇄 곁에서만!' })).toBeVisible();
    await setPad(page, 1, { connected: false });
    await expect(helpers.nth(2)).toHaveText('P3연결 끊김');
    await setPad(page, 3, { connected: true });
    await tapPad(page, 3, 'a');
    await expect(helpers.nth(2)).toHaveText('P3A 입김Y 점프');
    expect(partyOf(await diag(page)), 'IV-11 이어받기').toEqual(['kb-left', 'pad0', 'pad3', 'pad2']);
  };
  await Promise.all([walkPad(page, 0, 1, [[1.9, 1], [3.5, -2.45]]), lateJoin()]);
  const atCandle = await diag(page);
  expect(atCandle.run?.nudges, 'IV-11 멀리서 누르기, 굳은 사람, 이어받은 A는 기록이 없음').toEqual([]);
  expect(atCandle.audio, 'IV-11 이어받은 A는 입김이 아님').toMatchObject({ puff: 0, whistle: 0 });
  await tapTogether(page, [[0, 'y'], [0, 'a']]);
  await tapPad(page, 0, 'a');
  await expect(page.locator('.popup', { hasText: '직접은 반칙!' })).toBeVisible();
  await expectContrast(page, '.popup', 4.5);
  const foul = await diag(page);
  expect(foul.audio, 'IV-11 촛불에 직접, 두 키를 같이 누르면 입김 하나만, 0.5초 안에는 다시 못 씀').toMatchObject({ puff: 1, stomp: 0, whistle: 1 });
  expect(foul.art.characters[1].mood).toBe('puff');
  await expect.poll(async () => (await diag(page)).art.characters[1].mood, { intervals: [30] }).toBe('watch');

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setReducedMotion(true));
  await setPad(page, 0, { buttons: { y: true } });
  const still = await sampleDiag(page, 250, 20);
  await setPad(page, 0, { buttons: { y: false } });
  const stomping = still.filter((s) => s.d.art.characters[1].mood === 'stomp');
  expect(stomping.length, 'IV-13 줄인 움직임의 점프').toBeGreaterThan(3);
  for (const { d } of stomping) expect([d.art.characters[1].lift, d.art.fx.active], 'IV-13 줄인 움직임이면 뛰지 않고 입자도 없음').toEqual([0, 0]);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setReducedMotion(false));

  await setSpeed(page, 8);
  const seen = await pressEveryFrame(page, ['KeyR', 'KeyF', 'Space']);
  expect(seen, 'IV-10 창과 잠금을 모두 지나감').toEqual(expect.arrayContaining(['action', 'action+창', 'result+잠금', 'result']));
  await waitFrames(page, 3);
  const failed = await diag(page);
  expect(failed, 'IV-10 연타해도 결과 화면').toMatchObject({ phase: 'result', goalIndex: 0 });
  expectSameRun(failed, simulate(R, GOALS[0], walked), 'IV-11 걷기만 하면 걷지 않은 작동과 같음');
  await page.keyboard.down('KeyR');
  await expect.poll(() => page.locator('[data-act="skip"]').evaluate((e: HTMLElement) => parseInt(e.style.getPropertyValue('--fill'), 10)), { intervals: [30] }).toBeGreaterThan(20);
  await page.keyboard.up('KeyR');
  await waitFrames(page, 3);
  expect((await diag(page)).phase, 'IV-10 짧게 누른 R').toBe('result');
  expect(await page.locator('[data-act="skip"]').evaluate((e: HTMLElement) => e.style.getPropertyValue('--fill'))).toBe('0%');

  expect(standing(failed), '결과에서는 마지막에 선 자리').toEqual(standing(atCandle));
  await page.keyboard.press('Space');
  await waitPhase(page, 'repair');
  expect(standing(await diag(page)), '수리하면 작동 전 자리').toEqual(before);
  const layout = rescue('puff');
  await startRun(page, layout, 8);
  await waitLastChance(page);
  await Promise.all([walkPad(page, 0, 1, [[-1.7, -1.2], [-0.55, -1.8]]), walkPad(page, 3, 2, [[1.7, 1], [1.7, -1.3], [0.55, -1.5]]), walkPad(page, 2, 3, [[-1.6, 2.6]])]);
  const ready = await diag(page);
  expect(ready.players.map((p) => p.nudge), 'IV-11 곁에 선 두 사람').toEqual(['far', 'ok', 'ok', 'far']);
  const arrows = (d: Diag) => d.players.map((p) => p.aim !== null);
  expect(arrows(ready), '조준 화살표는 쓸 수 있는 사람만').toEqual([false, true, true, false]);
  await expect(page.locator('.helper.near')).toHaveCount(2);
  for (const selector of ['.helper.near b', '.helper.near span', '.helper.near kbd']) await expectContrast(page, selector, 4.5);
  await tapPad(page, 0, 'x');
  await setPad(page, 3, { connected: false });
  await waitFrames(page, 2);
  expect(arrows(await diag(page)), '연결이 끊기면 화살표도 없음').toEqual([false, true, false, false]);
  await setPad(page, 1, { connected: true });
  await tapPad(page, 1, 'a');
  const taken = await diag(page);
  expect(partyOf(taken), 'IV-11 곁에 선 자리를 이어받기').toEqual(['kb-left', 'pad0', 'pad1', 'pad2']);
  expect(taken.run?.nudges, 'IV-11 곁에서 이어받은 A도 기록이 없음').toEqual([]);
  expect(taken.run?.lastChance ?? 0, '창이 닫히기까지 남은 틱').toBeGreaterThan(30);
  await tapTogether(page, [[0, 'a'], [1, 'y']]);
  const both = await diag(page);
  expect(both.audio.clap, '고양이가 없으면 박수 키는 아무 일도 없음').toBe(0);
  expect(both.run?.nudges.map((n) => [n.player, n.kind, n.tick]), 'IV-3 두 명이 같은 틱에').toEqual([[1, 'puff', ready.run?.tick], [2, 'stomp', ready.run?.tick]]);
  await waitFrames(page, 6);
  await shot(page, 'nudge-4p', PARTY);
  expect(both.renderer.calls, 'IV-13 draw calls').toBeLessThanOrEqual(300);
  expect(both.renderer.triangles, 'IV-13 triangles').toBeLessThanOrEqual(750_000);
  await expect(helpers.nth(1)).toHaveText('P2썼어요');
  await expect(page.locator('#hud-action .chip.help')).toHaveCount(2);
  await expectContrast(page, '#hud-action .chip.help', 4.5);
  await tapPad(page, 0, 'y');
  expect((await diag(page)).run?.nudges, 'IV-11 한 번 쓴 사람').toHaveLength(2);
  await setSpeed(page, 8);
  await waitPhase(page, 'result');
  const helped = await diag(page);
  expectSameRun(helped, simulate(R, GOALS[0], layout, { nudges: both.run?.nudges }), 'IV-3 Node에서 기록으로 다시 돌린 것과 같음');
  expect(helped.session.goals[0], '요약에 남는 개입').toMatchObject({ runs: 2, nudges: 2 });

  await tapPad(page, 2, 'a');
  await waitPhase(page, 'replay');
  const again = await diag(page);
  for (const n of both.run?.nudges ?? []) expect(again.players[n.player].position, 'IV-3 리플레이에서 기록된 자리').toEqual({ x: n.xMm / 1000, z: n.zMm / 1000 });
  await tapPad(page, 2, 'a');
  await page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.run?.nudges.length === 2);
  expect((await diag(page)).run?.nudges, 'IV-3 리플레이의 기록').toEqual(both.run?.nudges);
  await waitPhase(page, 'result');
  const replayed = await diag(page);
  expect(replayed.replay, 'IV-3 리플레이').toMatchObject({ hash: helped.run?.hash, matches: true });
  expect(spots(again)[3], '리플레이에서 개입하지 않은 사람은 구경 자리').not.toEqual(spots(helped)[3]);
  expect(spots(replayed), '리플레이를 본 뒤에도 마지막에 선 자리').toEqual(spots(helped));
  expectSameRun(replayed, simulate(R, GOALS[0], layout, { nudges: both.run?.nudges }), 'IV-3 리플레이 뒤에도 같은 결과');
  await tapPad(page, 2, 'a');
  await waitPhase(page, 'replay');
  await tapPad(page, 0, 'start');
  await waitPhase(page, 'result');
  expect((await diag(page)).replay, 'IV-3 건너뛴 리플레이').toMatchObject({ hash: helped.run?.hash, matches: true });
  const log = await runLog(page);
  const moods = (phase: string) => new Set(log.filter((s) => s.phase === phase).flatMap((s) => s.moods));
  expect([...moods('action')], '작동 중 움직임').toEqual(expect.arrayContaining(['walk', 'watch', 'puff', 'stomp']));
  expect([...moods('replay')], '리플레이의 동작').toEqual(expect.arrayContaining(['watch', 'puff', 'stomp']));
  expect(errors).toEqual([]);
});

test('IV-12·IV-13 마지막 기회를 그만두고, 모두 굳으면 건너뛰고, 박수로 고양이를 몰아 살린다', async ({ page }) => {
  test.setTimeout(30_000);
  const errors = collectErrors(page);
  await recordRuns(page);
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left', 'pad0', 'pad1', 'pad2']);
  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  const R = await loadRapier();
  const box = page.locator('.last-chance');
  const gauge = () => page.locator('.last-chance .gauge i').evaluate((e: HTMLElement) => parseInt(e.style.width, 10));

  await startRun(page, rescue('puff'), 8);
  await expect(box).toBeHidden();
  await page.keyboard.down('Space');
  const opened = await waitLastChance(page);
  await expect(box).toBeVisible();
  await expect(box).toContainText('마지막 기회!');
  await expect(box).toContainText('그만하기');
  await expect(page.locator('.helper').first(), 'IV-13 고양이가 없으면 박수 안내도 없음').toHaveText('P1F 입김C 점프');
  expect(opened.camera.mode, 'IV-12 방 전체를 봄').toBe('overview');
  for (const selector of ['.last-chance span', '.last-chance strong', '.last-chance small', '.last-chance kbd', '.helper b', '.helper span', '.helper kbd']) await expectContrast(page, selector, 4.5);
  await settleCamera(page);
  await shot(page, 'last-chance', PARTY);
  expect(await gauge(), 'IV-12 창이 열리기 전부터 누르던 작동 키는 세지 않음').toBe(0);
  await page.keyboard.up('Space');
  await setPad(page, 0, { buttons: { start: true } });
  await expect.poll(gauge, { intervals: [30] }).toBeGreaterThan(10);
  await setPad(page, 0, { connected: false });
  await expect.poll(gauge, { message: 'IV-12 누르던 패드가 끊기면 게이지가 비워짐', intervals: [30] }).toBe(0);
  const stop = page.locator('.last-chance small');
  await expect(stop).toHaveText('그만하기 SpaceStart 길게');
  for (const i of [1, 2]) await setPad(page, i, { connected: false });
  await expect(stop, '그만하기는 연결된 기기의 키만').toHaveText('그만하기 Space 길게');
  for (const i of [0, 1, 2]) await setPad(page, i, { connected: true });
  const waiting = await diag(page);
  expect(waiting.run?.tick, 'IV-12 창 동안 멈춘 틱').toBe(opened.run?.tick);
  expect(waiting.run?.lastChance ?? 0).toBeLessThan(opened.run?.lastChance ?? 0);
  await page.keyboard.down('Space');
  await waitPhase(page, 'result');
  await page.keyboard.up('Space');
  expectSameRun(await diag(page), simulate(R, GOALS[0], rescue('puff')), 'IV-12 쓰지 않은 창은 결과에 남지 않음');
  await page.keyboard.down('KeyR');
  await waitPhase(page, 'goal');
  await page.keyboard.up('KeyR');

  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  await startRun(page, { placements: [], bodies: [0, 1, 2, 3].map((player) => ({ player, pose: 'pillar' as const, gx: -14 + player * 4, gz: 12, yMm: 0, rot: 20 })) }, 8);
  const clicked = await clickSkipWhileLocked(page);
  expect(clicked.ticks, 'IV-12 모두 굳은 작동을 끝까지 봄').toBeGreaterThan(200);
  expect(clicked.chances, 'IV-12 모두 굳으면 창이 열리지 않음').toBe(0);
  expect(clicked.lock, 'IV-10 잠금 중에 누름').toBeGreaterThan(0);
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  const frozenRun = (await diag(page)).session.goals[1];
  expect(frozenRun, 'IV-10 클릭으로 건너뜀').toMatchObject({ runs: 1, skipped: true });

  const tv = await diag(page);
  await expect(page.locator('#hud-build .tray .chip'), 'IV-13 TV 목표의 부품').toHaveCount(10);
  await expectCardsClear(page, tv);
  const tray = await boxOf(page, '#hud-build .tray');
  for (const p of [2, 4]) expect((await boxOf(page, `.player-card.p${p}`)).y - tray.y - tray.height, `IV-13 부품 목록과 P${p} 카드`).toBeGreaterThanOrEqual(8);
  await startRun(page, rescue('clap'), 1);
  await expect(page.locator('.helper').first(), 'IV-13 고양이가 있으면 박수 안내').toHaveText('P1F 입김C 점프R 박수');
  const corners = sampleDiag(page, 3600, 100);
  await Promise.all([
    walkKeys(page, 0, [[4.7, 3.7]]),
    walkPad(page, 0, 1, [[-3.4, 0], [-3.4, -3.2], [-4.7, -3.7]]),
    walkPad(page, 1, 2, [[2.2, 1.2], [2.5, -1.6], [4.5, -2.2], [4.7, -3.7]]),
    walkPad(page, 2, 3, [[-4.7, 3.7]]),
  ]);
  const walking = (await corners).filter((s) => s.d.phase === 'action' && s.d.run?.lastChance === null);
  for (const { t, d } of walking) {
    for (const [i, c] of d.art.characters.entries()) {
      if (!c.head) throw new Error('missing head');
      expect(c.head.x >= 0 && c.head.x <= 1280 && c.head.y >= 0 && c.head.y <= 720, `IV-13 ${Math.round(t)}ms P${i + 1} 머리 ${JSON.stringify(c.head)}`).toBe(true);
    }
  }
  const far = walking.at(-1)?.d.players.map((p) => [Math.round(p.position.x), Math.round(p.position.z)]);
  expect(far, 'IV-13 네 구석').toEqual([[5, 4], [-5, -4], [5, -4], [-5, 4]]);
  const tags = await page.locator('.name-tag:not([hidden])').evaluateAll((all) => all.map((tag) => tag.getBoundingClientRect().toJSON() as DOMRect));
  expect((await diag(page)).run?.lastChance, 'IV-13 창이 열리기 전의 카메라').toBeNull();
  expect(tags).toHaveLength(4);
  for (const [i, tag] of tags.entries()) expect(Math.min(tag.top, tag.left, 1280 - tag.right), `IV-13 P${i + 1} 이름표가 화면 안`).toBeGreaterThanOrEqual(0);

  await setSpeed(page, 8);
  const cat = await waitLastChance(page);
  await walkKeys(page, 0, [[2.6, 3.6], [1.9, 1.5]]);
  await page.keyboard.press('KeyR');
  await page.waitForFunction((tick) => (window.__THREE_GAME_DIAGNOSTICS__?.run?.tick ?? 0) > tick + 14, cat.run?.tick ?? 0);
  await expect(box, 'IV-12 개입하면 창이 닫힘').toBeHidden();
  await shot(page, 'cat', PARTY);
  const running = await diag(page);
  expect(running.audio, 'IV-9 박수와 울음소리').toMatchObject({ clap: 1, meow: 1 });
  expect(running.renderer.triangles, 'IV-13 triangles').toBeLessThanOrEqual(750_000);
  await waitPhase(page, 'result');
  const saved = await diag(page);
  expect(saved.run, 'IV-12 박수로 살림').toMatchObject({ success: true, nudges: [{ player: 0, kind: 'clap', tick: cat.run?.tick }] });
  expectSameRun(saved, simulate(R, GOALS[2], rescue('clap'), { nudges: saved.run?.nudges }), 'IV-3 창에서 쓴 기록');
  await expect(page.locator('.help-line')).toHaveText('P1의 박수가 살렸어요!');
  await expectContrast(page, '.help-line', 4.5);
  await expect(page.locator('#screen-result .chip')).toHaveText([/볼링공/, /도미노/, /P1 박수/, /고양이/]);
  await settleCamera(page);
  await shot(page, 'nudge-result', PARTY);
  const calls = Math.max(...(await runLog(page)).map((s) => s.calls));
  expect(calls, 'IV-13 draw calls').toBeLessThanOrEqual(300);
  expect(errors).toEqual([]);
});

test('CL-4~CL-9·CL-12 네 명이 한꺼번에 살린 작동을 클립으로 저장하면 누가 무엇을 해서 어떻게 끝났는지 영상에 담긴다', async ({ page }) => {
  test.setTimeout(30_000);
  const errors = collectErrors(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['kb-left', 'pad0', 'pad1', 'pad2']);
  await page.keyboard.press('Space');
  await waitPhase(page, 'goal');
  await page.keyboard.press('Space');
  await waitPhase(page, 'build');
  await skipGoals(page, 2);
  await startRun(page, rescue('stomp'), 8);
  const opened = await waitLastChance(page);
  await Promise.all([walkKeys(page, 0, [[-3.2, 2.6]]), walkPad(page, 0, 1, [[-3.47, 1.79]]), walkPad(page, 1, 2, [[-2.7, 2.2]]), walkPad(page, 2, 3, [[-2.6, 1.3]])]);
  await actAtOnce(page, 'KeyF', [[0, 3], [1, 0], [2, 0]]);
  await setSpeed(page, 8);
  await waitPhase(page, 'result');
  const saved = await diag(page);
  const together = ['puff', 'stomp', 'puff', 'puff'].map((kind, player) => ({ player, kind, tick: opened.run?.tick }));
  expect(saved.run, '넷이 한 틱에 개입해 살린 작동').toMatchObject({ success: true, nudges: together });
  await expect(page.locator('.help-line')).toHaveText('P4의 입김이 살렸어요!');
  await setSpeed(page, 1);

  const button = page.locator('#screen-result [data-act="clip"]');
  await expect(button.locator('kbd'), 'CL-4 참가한 기기의 키').toHaveText(['C', 'Y']);
  await page.waitForTimeout(1500);
  const earlier = requests.length;
  const [download, samples] = await Promise.all([page.waitForEvent('download'), watchClip(page), button.click()]);
  await waitPhase(page, 'result');
  const after = await diag(page);
  expect(requests.slice(earlier).filter((url) => !url.startsWith('blob:')), 'CL-12 클립을 만드는 동안의 요청').toEqual([]);
  expect(after.clip, 'CL-9 다시 돌린 작동').toMatchObject({ hash: saved.run?.hash, matches: true, saved: 1, problem: null, sound: true });
  const node = simulate(await loadRapier(), GOALS[2], rescue('stomp'), { nudges: saved.run?.nudges });
  expect(after.run?.hash, 'CL-9 Node에서 다시 돌린 것과 같음').toBe(node.hash);
  expect(after.players.map((p) => p.position), '클립 뒤에도 마지막에 선 자리').toEqual(saved.players.map((p) => p.position));

  const file = await openClip(page, download);
  await expect(page.locator('.clip-note'), 'CL-5 결과 카드의 파일 이름').toHaveText(`저장했어요: ${file.name}`);
  expect(file.name).toMatch(/^인간장치_TV켜기_성공_\d{4}-\d{6}\.(mp4|webm)$/);
  expect([file.width, file.height], 'CL-5 크기').toEqual([1280, 720]);
  expect(Math.abs(file.seconds - after.clip.seconds), `CL-5 길이 ${file.seconds} ${after.clip.seconds}`).toBeLessThanOrEqual(0.3);
  expect(file.bytes.length, 'CL-5 용량').toBeLessThanOrEqual(10_000_000);
  if (file.name.endsWith('mp4')) expect(file.bytes.toString('latin1', 4, 8), 'CL-5 mp4 머리').toBe('ftyp');
  else expect(file.bytes.toString('hex', 0, 4), 'CL-5 webm 머리').toBe('1a45dfa3');

  const says = (s: ClipSample, text: string) => s.clip.texts.some((t) => t.text === text);
  const helping = samples.filter((s) => ['P1 입김!', 'P2 점프!', 'P3 입김!', 'P4 입김!'].every((text) => says(s, text)));
  const winning = samples.find((s) => s.success) as ClipSample;
  const ending = samples.filter((s) => s.clip.state === 'card' && says(s, '성공!'));
  expect([helping.length, ending.length].every((n) => n > 60), 'CL-8 개입 문구와 카드가 1초 넘게 보임').toBe(true);
  expect(ending.at(-1)?.clip.texts.map((t) => t.text), 'CL-8 카드').toEqual(expect.arrayContaining(['성공!', 'P4의 입김이 살렸어요!', '연쇄 2단계', '인간 장치']));
  const hidden = helping.flatMap((s) => {
    const callTop = Math.min(...s.clip.texts.filter((t) => t.size === 64).map((t) => t.y));
    return s.heads.flatMap((head, i) => [...hiddenBy(s, head).map((by) => `P${i + 1} 머리: ${by}`), ...(onFloor(s, saved.players[i].position).y < callTop ? [] : [`P${i + 1} 발`])]);
  });
  expect([...new Set(hidden)], 'CL-6 개입한 네 명이 글자 판에 가리지 않음').toEqual([]);
  const won = samples.filter((s) => s.success && s.clip.state === 'run');
  expect([...new Set(won.flatMap((s) => hiddenBy(s, s.clip.target)))], 'CL-6 성공한 순간부터 TV가 글자 판에 가리지 않음').toEqual([]);
  const [start, end] = planClip(node).fast ?? [0, 0];
  const rushed = samples.filter((s) => says(s, '빨리 감기 »'));
  expect(end - start, '오래 기다린 배치').toBeGreaterThan(400);
  expect(Math.abs(rushed[0].tick - start), 'CL-2 기다린 구간부터').toBeLessThanOrEqual(16);
  expect(Math.abs((rushed.at(-1)?.tick ?? 0) - end), 'CL-2 개입 2초 앞까지').toBeLessThanOrEqual(16);
  expect(Math.abs((rushed.at(-1)?.clip.seconds ?? 0) - rushed[0].clip.seconds - 1), 'CL-2 1초로 감음').toBeLessThanOrEqual(0.15);
  expect(samples[0].tick, 'CL-2 끊기기 전의 마지막 연쇄부터').toBeLessThan(node.chain.at(-1)?.tick ?? 0);
  expect(Math.abs(after.clip.seconds - after.clip.planned), 'CL-5 계획한 길이').toBeLessThanOrEqual(0.7);
  expect(ending.at(-1)?.roomRight ?? 0, 'CL-6 방이 카드 왼쪽에 들어옴').toBeLessThan(656);
  expect(Math.max(...samples.map((s) => s.calls)), 'CL-6 그리기').toBeLessThanOrEqual(300);
  expect(samples.flatMap((s) => s.clip.texts).filter((t) => t.x < 0 || t.y < 0 || t.x + t.width > 1280 || t.y + t.height > 720), 'CL-8 화면 밖으로 나간 글자').toEqual([]);
  const shifts = saved.players.flatMap(({ position }, i) => {
    const above = samples.filter((s) => s.clip.state === 'run').map((s) => onFloor(s, position).y - (s.clip.texts.find((t) => t.text === `P${i + 1}`)?.y ?? NaN));
    return above.slice(1).map((y, k) => Math.abs(y - above[k]));
  });
  expect(Math.max(...shifts), 'GD-8 점프하는 순간에도 이름표가 튀거나 사라지지 않음').toBeLessThan(15);

  const cardAt = ending[0].clip.seconds;
  const help = await file.picture(helping[3].clip.seconds, `${PARTY}/clip-nudge`);
  const win = await file.picture(winning.clip.seconds + 1, `${PARTY}/clip-win`);
  const card = await file.picture(cardAt + 1.4, `${PARTY}/clip-card`);
  for (const [name, png] of [['개입', help], ['성공', win]] as const) expect(colorsIn(png, 440, 210, 400, 300), `CL-6 ${name} 그림`).toBeGreaterThanOrEqual(16);
  expect(colorsIn(card, 0, 60, 620, 600), 'CL-6 마무리 그림').toBeGreaterThanOrEqual(16);
  expect(changedShare(help, win), 'CL-6 개입과 성공 그림이 다름').toBeGreaterThan(0.01);
  expect(changedShare(win, card), 'CL-6 성공과 마무리 그림이 다름').toBeGreaterThan(0.1);
  expect(await file.loudest(0, cardAt), 'CL-7 작동 부분의 소리').toBeGreaterThanOrEqual(0.01);
  expect(await file.loudest(cardAt, file.seconds), 'CL-7 마무리의 소리').toBeGreaterThanOrEqual(0.01);
  await file.close();
  const home = new URL(page.url()).origin;
  expect(requests.filter((url) => !/^(blob|data):/.test(url) && new URL(url).origin !== home), 'CL-12 밖으로 나간 요청').toEqual([]);
  expect(errors).toEqual([]);
});

test('CL-4·CL-5·CL-7·CL-9~CL-11 패드로만 실패한 작동을 저장하고, 그만두거나 화면이 숨으면 파일이 없다', async ({ page }) => {
  test.setTimeout(15_000);
  const errors = collectErrors(page);
  const downloads: string[] = [];
  page.on('download', (d) => downloads.push(d.suggestedFilename()));
  await installPads(page);
  await openGame(page);
  await joinParty(page, ['pad0']);
  await tapPad(page, 0, 'start');
  await waitPhase(page, 'goal');
  await tapPad(page, 0, 'start');
  await waitPhase(page, 'build');
  const before = await diag(page);
  await page.evaluate(() => {
    const original = MediaRecorder.isTypeSupported;
    MediaRecorder.isTypeSupported = () => false;
    (window as unknown as { __allowClips: () => void }).__allowClips = () => {
      MediaRecorder.isTypeSupported = original;
    };
  });
  await startRun(page, { placements: [], bodies: [] }, 8);
  await waitPhase(page, 'result');
  const button = page.locator('#screen-result [data-act="clip"]');
  const note = page.locator('.clip-note');
  await expect(button, 'CL-4 되는 형식이 없음').toBeHidden();
  await expect(note).toHaveText('이 브라우저에서는 클립을 저장할 수 없어요');
  await tapPad(page, 0, 'y');
  const failed = await diag(page);
  expect(failed, 'CL-4 형식이 없으면 키도 무시').toMatchObject({ phase: 'result', clip: { state: 'idle', format: null }, run: { success: false } });
  await page.evaluate(() => (window as unknown as { __allowClips: () => void }).__allowClips());
  await tapPad(page, 0, 'a');
  await waitPhase(page, 'replay');
  await tapPad(page, 0, 'start');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.resultLock ?? 0) > 0);
  await tapPad(page, 0, 'y');
  expect((await diag(page)).phase, 'CL-4 잠금 중에 누른 키는 무시').toBe('result');
  await waitPhase(page, 'result');
  await expect(button).toBeVisible();

  const rolling = () => page.waitForFunction(() => window.__THREE_GAME_DIAGNOSTICS__?.clip.state === 'run');
  const expectNoFile = async (problem: string, text: string) => {
    await waitPhase(page, 'result');
    const d = await diag(page);
    expect(d.clip, `CL-10 ${problem}`).toMatchObject({ state: 'idle', problem, saved: 0, matches: true });
    expect([d.run?.hash, d.run?.breakPoint, d.players[0].position], `CL-10 ${problem} 뒤의 결과`).toEqual([failed.run?.hash, failed.run?.breakPoint, failed.players[0].position]);
    await expect(note).toHaveText(text);
    await expect(page.locator('.float-label.break')).toBeVisible();
  };
  await tapPad(page, 0, 'y');
  await rolling();
  await expect(page.locator('#hud-clip')).toContainText('그만두기');
  await tapPad(page, 0, 'start');
  await expectNoFile('cancelled', '클립 저장을 그만뒀어요');
  await tapPad(page, 0, 'y');
  await rolling();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete (document as unknown as { hidden?: boolean }).hidden;
  });
  await expectNoFile('hidden', '화면이 멈춰서 저장하지 못했어요');

  await page.setViewportSize({ width: 1000, height: 900 });
  await setSpeed(page, 4);
  const waiting = page.waitForEvent('download');
  const watching = watchClip(page);
  await tapPad(page, 0, 'y');
  await rolling();
  await tapPad(page, 0, 'y');
  await page.setViewportSize({ width: 1100, height: 800 });
  await setPad(page, 0, { connected: false });
  const [download, samples] = await Promise.all([waiting, watching]);
  await waitPhase(page, 'result');
  const after = await diag(page);
  expect(after.clip, 'CL-9 실패한 작동의 클립').toMatchObject({ hash: failed.run?.hash, matches: true, saved: 1, sound: false, problem: null });
  expect(after.canvas, 'CL-11 창 크기로 되돌아옴').toMatchObject({ clientWidth: 1100, clientHeight: 800, width: 1100, height: 800 });
  const views = samples.filter((s) => s.clip.state === 'run').map((s) => s.roomRight);
  expect(Math.max(...views) - Math.min(...views), 'CL-6 카메라가 연쇄를 따라감').toBeGreaterThan(100);
  const file = await openClip(page, download);
  expect([file.width, file.height], 'CL-11 창 크기와 상관없음').toEqual([1280, 720]);
  expect(file.name).toContain('_촛불끄기_실패_');
  expect(file.bytes.includes('mp4a') || file.bytes.includes('A_OPUS'), 'CL-7 소리 트랙이 없음').toBe(false);
  await expect(note).toHaveText(`저장했어요: ${file.name} · 소리 없이 저장했어요. 창을 한 번 클릭하면 다음부터 소리가 들어가요`);
  const cardAt = samples.find((s) => s.clip.texts.some((t) => t.text === '실패…'))?.clip.seconds ?? 0;
  const fail = await file.picture(cardAt + 1.4, `${PARTY}/clip-fail`);
  expect(colorsIn(fail, 0, 60, 620, 600), 'CL-6 실패한 마무리 그림').toBeGreaterThanOrEqual(16);
  expect(samples.at(-1)?.clip.texts.map((t) => t.text), 'CL-8 실패한 카드').toEqual(expect.arrayContaining(['실패…', '여기서 끊겼어요', '인간 장치']));
  await file.close();
  await setPad(page, 0, { connected: true });
  await waitFrames(page);
  await tapPad(page, 0, 'start');
  await waitPhase(page, 'repair');
  const repair = await diag(page);
  expect([repair.layout, repair.players[0].position], 'CL-11 수리하면 작동 전과 같음').toEqual([before.layout, before.players[0].position]);
  await startRun(page, { placements: [], bodies: [] }, 8);
  await waitPhase(page, 'result');
  await expect(note, 'CL-11 다음 결과에는 안내 문구가 없음').toHaveText('');
  expect(downloads, 'CL-10 파일은 하나').toEqual([file.name]);
  expect(errors).toEqual([]);
});
