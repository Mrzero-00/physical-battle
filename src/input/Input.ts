// 키보드 2분할·게임패드 입력 (플레이어별 의도, 눌림 감지, 단계 전환 시 잔여 키 무시)
export interface PlayerIntent {
  moveX: number;
  moveY: number;
  action: boolean;
  rotLeft: boolean;
  rotRight: boolean;
  cycle: boolean;
  freeze: boolean;
  runHeld: boolean;
  runPressed: boolean;
}

interface KeyMap {
  up: string;
  down: string;
  left: string;
  right: string;
  action: string;
  rotLeft: string;
  rotRight: string;
  cycle: string;
  freeze: string;
  run: string;
}

export const KEYS: KeyMap[] = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', action: 'KeyF', rotLeft: 'KeyQ', rotRight: 'KeyE', cycle: 'KeyR', freeze: 'KeyC', run: 'Space' },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', action: 'Slash', rotLeft: 'Comma', rotRight: 'Period', cycle: 'Semicolon', freeze: 'Quote', run: 'Enter' },
];

const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, start: 9, up: 12, down: 13, left: 14, right: 15 };
const DEADZONE = 0.2;
const EXTRA_KEYS = ['Digit1', 'Digit2', 'Numpad1', 'Numpad2', 'NumpadEnter', 'Escape'];
const GAME_KEYS = new Set([...KEYS.flatMap((k) => Object.values(k)), ...EXTRA_KEYS]);

function emptyIntent(): PlayerIntent {
  return { moveX: 0, moveY: 0, action: false, rotLeft: false, rotRight: false, cycle: false, freeze: false, runHeld: false, runPressed: false };
}

export class Input {
  private readonly down = new Set<string>();
  private readonly stale = new Set<string>();
  private pressedQueue = new Set<string>();
  private pressedFrame = new Set<string>();
  private padPrev: boolean[][] = [[], []];
  private padStale: boolean[][] = [[], []];
  private readonly intents: PlayerIntent[] = [emptyIntent(), emptyIntent()];
  padCount = 0;
  padStick: number[] = [0, 0];
  padStickPressed: number[] = [0, 0];
  private stickPrev: number[] = [0, 0];

  constructor(private readonly target: Window = window) {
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
    this.padStale = this.padPrev.map((buttons) => buttons.map((b) => b));
  }

  private held(code: string): boolean {
    return this.down.has(code) && !this.stale.has(code);
  }

  pressed(code: string): boolean {
    return this.pressedFrame.has(code);
  }

  update(): void {
    this.pressedFrame = this.pressedQueue;
    this.pressedQueue = new Set();
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((p): p is Gamepad => Boolean(p)) : [];
    this.padCount = pads.length;
    for (let i = 0; i < 2; i++) {
      const k = KEYS[i];
      let mx = (this.held(k.right) ? 1 : 0) - (this.held(k.left) ? 1 : 0);
      let my = (this.held(k.up) ? 1 : 0) - (this.held(k.down) ? 1 : 0);
      const intent: PlayerIntent = {
        moveX: mx,
        moveY: my,
        action: this.pressed(k.action),
        rotLeft: this.pressed(k.rotLeft),
        rotRight: this.pressed(k.rotRight),
        cycle: this.pressed(k.cycle),
        freeze: this.pressed(k.freeze),
        runHeld: this.held(k.run) || (i === 1 && this.held('NumpadEnter')),
        runPressed: this.pressed(k.run) || (i === 1 && this.pressed('NumpadEnter')),
      };
      const pad = pads[i];
      if (pad) {
        const buttons = pad.buttons.map((b) => b.pressed);
        const prev = this.padPrev[i] ?? [];
        const staleRow = this.padStale[i] ?? [];
        const live = (b: number) => Boolean(buttons[b]) && !staleRow[b];
        const edge = (b: number) => live(b) && !prev[b];
        for (let b = 0; b < buttons.length; b++) if (!buttons[b]) staleRow[b] = false;
        this.padStale[i] = staleRow;
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        const sx = Math.abs(ax) > DEADZONE ? ax : 0;
        const sy = Math.abs(ay) > DEADZONE ? -ay : 0;
        mx = Math.abs(sx) > Math.abs(mx) ? sx : mx;
        my = Math.abs(sy) > Math.abs(my) ? sy : my;
        if (live(PAD.left)) mx = -1;
        if (live(PAD.right)) mx = 1;
        if (live(PAD.up)) my = 1;
        if (live(PAD.down)) my = -1;
        intent.moveX = mx;
        intent.moveY = my;
        intent.action ||= edge(PAD.a);
        intent.cycle ||= edge(PAD.x);
        intent.freeze ||= edge(PAD.y);
        intent.rotLeft ||= edge(PAD.lb);
        intent.rotRight ||= edge(PAD.rb);
        intent.runHeld ||= live(PAD.start);
        intent.runPressed ||= edge(PAD.start);
        this.padPrev[i] = buttons;
        const stick = sx > 0.5 ? 1 : sx < -0.5 ? -1 : 0;
        this.padStickPressed[i] = stick !== 0 && stick !== this.stickPrev[i] ? stick : 0;
        this.stickPrev[i] = stick;
        this.padStick[i] = stick;
      } else {
        this.padPrev[i] = [];
        this.padStickPressed[i] = 0;
      }
      const len = Math.sqrt(intent.moveX * intent.moveX + intent.moveY * intent.moveY);
      if (len > 1) {
        intent.moveX /= len;
        intent.moveY /= len;
      }
      this.intents[i] = intent;
    }
  }

  intent(player: number): PlayerIntent {
    return this.intents[player] ?? emptyIntent();
  }

  padButtonPressed(player: number, button: 'a' | 'x' | 'b'): boolean {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((p): p is Gamepad => Boolean(p)) : [];
    const pad = pads[player];
    if (!pad) return false;
    const index = PAD[button];
    return Boolean(pad.buttons[index]?.pressed) && !(this.padStale[player]?.[index]);
  }
}
