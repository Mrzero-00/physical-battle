// 모의 패드 네 칸 (getGamepads를 대신하는 목록, 연결·끊김·스틱·버튼, 프레임 대기)
import type { Page } from '@playwright/test';

const BUTTONS = { a: 0, x: 2, y: 3, lb: 4, rb: 5, start: 9 } as const;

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
