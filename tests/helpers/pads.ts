// 모의 패드 네 칸 (getGamepads를 대신하는 목록, 연결·끊김·스틱·버튼, 함께 누르기, 자리까지 걷기, 프레임 대기)
import { expect, type Page } from '@playwright/test';

const BUTTONS = { a: 0, x: 2, y: 3, lb: 4, rb: 5, start: 9 } as const;

const SLOWEST = 0.32;
const WALK_PATIENCE = 5000;

export type PadButton = keyof typeof BUTTONS;

interface PadPatch {
  connected?: boolean;
  stick?: [number, number];
  buttons?: Partial<Record<PadButton, boolean>>;
}

interface MockPad {
  id: string;
  index: number;
  connected: boolean;
  mapping: string;
  timestamp: number;
  axes: number[];
  buttons: { pressed: boolean; value: number }[];
}

export async function installPads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pads: (MockPad | null)[] = [null, null, null, null];
    (window as unknown as { __pads: typeof pads }).__pads = pads;
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [...pads] });
  });
}

export async function setPad(page: Page, index: number, patch: PadPatch): Promise<void> {
  const buttons = Object.entries(patch.buttons ?? {}).map(([name, pressed]) => [BUTTONS[name as PadButton], pressed] as const);
  await page.evaluate(
    ({ index, connected, stick, buttons }) => {
      const { __pads: pads } = window as unknown as { __pads: (MockPad | null)[] };
      if (connected === false) {
        pads[index] = null;
        return;
      }
      const pad = pads[index] ?? { id: 'mock', index, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      pads[index] = pad;
      if (stick) pad.axes = [...stick, 0, 0];
      for (const [button, pressed] of buttons) pad.buttons[button] = { pressed, value: pressed ? 1 : 0 };
    },
    { index, connected: patch.connected, stick: patch.stick, buttons },
  );
}

export async function waitFrames(page: Page, count = 2): Promise<void> {
  const from = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0);
  await page.waitForFunction((least) => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) >= least, from + count);
}

export async function tapPad(page: Page, index: number, button: PadButton): Promise<void> {
  await setPad(page, index, { buttons: { [button]: true } });
  await waitFrames(page);
  await setPad(page, index, { buttons: { [button]: false } });
  await waitFrames(page);
}

export async function tapTogether(page: Page, presses: [number, PadButton][]): Promise<void> {
  const targets = presses.map(([index, name]) => [index, BUTTONS[name]] as const);
  for (const pressed of [true, false]) {
    await page.evaluate(
      ({ targets, pressed }) => {
        const { __pads: pads } = window as unknown as { __pads: (MockPad | null)[] };
        for (const [index, button] of targets) {
          const pad = pads[index];
          if (!pad) throw new Error(`pad ${index} is not connected`);
          pad.buttons[button] = { pressed, value: pressed ? 1 : 0 };
        }
      },
      { targets, pressed },
    );
    await waitFrames(page);
  }
}

export async function walkPad(page: Page, index: number, player: number, route: [number, number][]): Promise<void> {
  const short = await page.evaluate(
    ({ index, player, route, slowest, patience }) =>
      new Promise<number>((resolve) => {
        const pad = (window as unknown as { __pads: (MockPad | null)[] }).__pads[index];
        const started = performance.now();
        let leg = 0;
        const step = () => {
          const at = window.__THREE_GAME_DIAGNOSTICS__?.players[player]?.position;
          if (!pad || !at) throw new Error(`P${player + 1} cannot walk`);
          const [dx, dz] = [route[leg][0] - at.x, route[leg][1] - at.z];
          const left = Math.hypot(dx, dz);
          const last = leg === route.length - 1;
          if (!last && left < 0.2) {
            leg += 1;
            step();
            return;
          }
          const arrived = left < 0.05;
          if (arrived || performance.now() - started > patience) {
            pad.axes = [0, 0, 0, 0];
            resolve(arrived ? 0 : left);
            return;
          }
          const pull = Math.max(slowest, Math.min(1, left * 4)) / left;
          pad.axes = [(dx - dz) * Math.SQRT1_2 * pull, (dx + dz) * Math.SQRT1_2 * pull, 0, 0];
          requestAnimationFrame(step);
        };
        step();
      }),
    { index, player, route, slowest: SLOWEST, patience: WALK_PATIENCE },
  );
  expect(short, `P${player + 1}가 ${JSON.stringify(route.at(-1))}까지 남은 거리`).toBe(0);
}
