// 기기별 입력 (키보드 둘·패드 넷, 눌림 감지, 단계 전환 때 남은 키 무시, 참가 명단에 맞춘 합치기)
import { DEVICES, DEVICE_ORDER, type DeviceId, type KeyMap } from './devices';

export interface PlayerIntent {
  moveX: number;
  moveY: number;
  action: boolean;
  rotLeft: boolean;
  rotRight: boolean;
  cycle: boolean;
  cycleHeld: boolean;
  freeze: boolean;
  runHeld: boolean;
  runPressed: boolean;
}

export interface PadLike {
  index: number;
  connected: boolean;
  axes: readonly number[];
  buttons: readonly { pressed: boolean }[];
}

export type PadReader = () => readonly (PadLike | null)[];

interface PadState {
  connected: boolean;
  buttons: boolean[];
  stale: boolean[];
}

const PAD = { a: 0, x: 2, y: 3, lb: 4, rb: 5, start: 9, up: 12, down: 13, left: 14, right: 15 };
const DEADZONE = 0.2;
const QUICK_KEYS = ['Digit1', 'Digit2', 'Numpad1', 'Numpad2'];
const KEY_MAPS = DEVICE_ORDER.map((d) => DEVICES[d].keys).filter((k): k is KeyMap => k !== null);
const RUN_KEYS = KEY_MAPS.flatMap((k) => k.run);
const GAME_KEYS = new Set([...KEY_MAPS.flatMap((k) => Object.values(k).flat() as string[]), ...QUICK_KEYS]);

function emptyIntent(): PlayerIntent {
  return { moveX: 0, moveY: 0, action: false, rotLeft: false, rotRight: false, cycle: false, cycleHeld: false, freeze: false, runHeld: false, runPressed: false };
}

function isActive(i: PlayerIntent): boolean {
  return i.moveX !== 0 || i.moveY !== 0 || i.action || i.rotLeft || i.rotRight || i.cycle || i.cycleHeld || i.freeze || i.runHeld || i.runPressed;
}

function browserPads(): readonly (PadLike | null)[] {
  return typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
}

export class Input {
  private readonly down = new Set<string>();
  private readonly stale = new Set<string>();
  private pressedQueue = new Set<string>();
  private pressedFrame = new Set<string>();
  private readonly pads = new Map<DeviceId, PadState>();
  private readonly intents = new Map<DeviceId, PlayerIntent>();
  private readonly used = new Map<DeviceId, number>();
  private roster: DeviceId[][] = [];
  private tick = 0;

  constructor(
    private readonly target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
    private readonly readPads: PadReader = browserPads,
  ) {
    for (const d of DEVICE_ORDER) {
      this.intents.set(d, emptyIntent());
      if (DEVICES[d].pad !== null) this.pads.set(d, { connected: false, buttons: [], stale: [] });
    }
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
  }

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    this.down.add(event.code);
    if (!this.stale.has(event.code)) this.pressedQueue.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    this.down.delete(event.code);
    this.stale.delete(event.code);
  };

  private readonly onBlur = () => {
    this.down.clear();
    this.stale.clear();
    this.pressedQueue.clear();
  };

  resetHeld(): void {
    for (const code of this.down) this.stale.add(code);
    this.pressedQueue.clear();
    this.pressedFrame.clear();
    for (const d of DEVICE_ORDER) this.releaseUntilUp(d);
  }

  ignoreHeldRun(): void {
    for (const code of RUN_KEYS) if (this.down.has(code)) this.stale.add(code);
    for (const pad of this.pads.values()) if (pad.buttons[PAD.start]) pad.stale[PAD.start] = true;
  }

  releaseUntilUp(device: DeviceId): void {
    const pad = this.pads.get(device);
    if (pad) pad.stale = [...pad.buttons];
    this.intents.set(device, emptyIntent());
  }

  setRoster(roster: DeviceId[][]): void {
    this.roster = roster.map((devices) => [...devices]);
  }

  connected(device: DeviceId): boolean {
    return this.pads.get(device)?.connected ?? true;
  }

  usedAt(device: DeviceId): number {
    return this.used.get(device) ?? 0;
  }

  forgetUse(): void {
    this.used.clear();
  }

  get padCount(): number {
    return [...this.pads.values()].filter((p) => p.connected).length;
  }

  private held(code: string): boolean {
    return this.down.has(code) && !this.stale.has(code);
  }

  pressed(code: string): boolean {
    return this.pressedFrame.has(code);
  }

  update(): void {
    this.tick += 1;
    this.pressedFrame = this.pressedQueue;
    this.pressedQueue = new Set();
    const pads = this.readPads();
    for (const d of DEVICE_ORDER) {
      const { keys, pad } = DEVICES[d];
      const intent = keys ? this.keyIntent(keys) : this.padIntent(d, pads.find((p) => p?.index === pad) ?? null);
      this.intents.set(d, intent);
      if (isActive(intent)) this.used.set(d, this.tick);
    }
  }

  private keyIntent(k: KeyMap): PlayerIntent {
    return {
      moveX: (this.held(k.right) ? 1 : 0) - (this.held(k.left) ? 1 : 0),
      moveY: (this.held(k.up) ? 1 : 0) - (this.held(k.down) ? 1 : 0),
      action: this.pressed(k.action),
      rotLeft: this.pressed(k.rotLeft),
      rotRight: this.pressed(k.rotRight),
      cycle: this.pressed(k.cycle),
      cycleHeld: this.held(k.cycle),
      freeze: this.pressed(k.freeze),
      runHeld: k.run.some((code) => this.held(code)),
      runPressed: k.run.some((code) => this.pressed(code)),
    };
  }

  private padIntent(device: DeviceId, pad: PadLike | null): PlayerIntent {
    const state = this.pads.get(device);
    if (!state) return emptyIntent();
    if (!pad?.connected) {
      state.connected = false;
      state.buttons = [];
      state.stale = [];
      return emptyIntent();
    }
    const now = pad.buttons.map((b) => b.pressed);
    if (!state.connected && this.roster.some((devices) => devices.includes(device))) state.stale = [...now];
    const before = state.buttons;
    state.connected = true;
    state.buttons = now;
    state.stale = now.map((pressed, b) => pressed && Boolean(state.stale[b]));
    const live = (b: number) => Boolean(now[b]) && !state.stale[b];
    const edge = (b: number) => live(b) && !before[b];
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    let moveX = Math.abs(ax) > DEADZONE ? ax : 0;
    let moveY = Math.abs(ay) > DEADZONE ? -ay : 0;
    if (live(PAD.left)) moveX = -1;
    if (live(PAD.right)) moveX = 1;
    if (live(PAD.up)) moveY = 1;
    if (live(PAD.down)) moveY = -1;
    return {
      moveX,
      moveY,
      action: edge(PAD.a),
      rotLeft: edge(PAD.lb),
      rotRight: edge(PAD.rb),
      cycle: edge(PAD.x),
      cycleHeld: live(PAD.x),
      freeze: edge(PAD.y),
      runHeld: live(PAD.start),
      runPressed: edge(PAD.start),
    };
  }

  device(device: DeviceId): PlayerIntent {
    return this.intents.get(device) ?? emptyIntent();
  }

  intent(player: number): PlayerIntent {
    const merged = (this.roster[player] ?? []).map((d) => this.device(d)).reduce(
      (a, b) => ({
        moveX: Math.abs(b.moveX) > Math.abs(a.moveX) ? b.moveX : a.moveX,
        moveY: Math.abs(b.moveY) > Math.abs(a.moveY) ? b.moveY : a.moveY,
        action: a.action || b.action,
        rotLeft: a.rotLeft || b.rotLeft,
        rotRight: a.rotRight || b.rotRight,
        cycle: a.cycle || b.cycle,
        cycleHeld: a.cycleHeld || b.cycleHeld,
        freeze: a.freeze || b.freeze,
        runHeld: a.runHeld || b.runHeld,
        runPressed: a.runPressed || b.runPressed,
      }),
      emptyIntent(),
    );
    const len = Math.sqrt(merged.moveX * merged.moveX + merged.moveY * merged.moveY);
    if (len > 1) {
      merged.moveX /= len;
      merged.moveY /= len;
    }
    return merged;
  }
}
