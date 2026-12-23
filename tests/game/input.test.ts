// PT-5·PT-6 기기별 입력 테스트 (빈 칸 있는 패드, 끊김·재연결, 눌린 채 넘어온 키, 기기 합치기)
import { beforeEach, describe, expect, test } from 'vitest';
import { DEVICE_ORDER, keyNames } from '../../src/input/devices';
import { Input, type PadLike } from '../../src/input/Input';

const A = 0;
const X = 2;
const START = 9;
const RIGHT = 15;
const IDLE = { moveX: 0, moveY: 0, action: false, rotLeft: false, rotRight: false, cycle: false, cycleHeld: false, freeze: false, runHeld: false, runPressed: false };

type Handler = (event: { code: string; repeat: boolean; preventDefault: () => void }) => void;

class Keyboard {
  readonly handlers = new Map<string, Handler>();
  addEventListener(type: string, handler: unknown): void {
    this.handlers.set(type, handler as Handler);
  }
  removeEventListener(type: string): void {
    this.handlers.delete(type);
  }
  down(code: string): void {
    this.handlers.get('keydown')?.({ code, repeat: false, preventDefault: () => undefined });
  }
  up(code: string): void {
    this.handlers.get('keyup')?.({ code, repeat: false, preventDefault: () => undefined });
  }
}

interface MockPad extends PadLike {
  connected: boolean;
  axes: number[];
  buttons: { pressed: boolean }[];
}

let keyboard: Keyboard;
let pads: (MockPad | null)[];
let input: Input;

function plug(index: number, pressed: number[] = []): MockPad {
  const pad: MockPad = { index, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, b) => ({ pressed: pressed.includes(b) })) };
  pads[index] = pad;
  return pad;
}

beforeEach(() => {
  keyboard = new Keyboard();
  pads = [null, null, null, null];
  input = new Input(keyboard as unknown as Window, () => pads);
});

describe('PT-6 패드 번호', () => {
  test('[null, pad, null, pad]에서 pad1·pad3의 입력만 나온다', () => {
    plug(1, [A]).axes[0] = 1;
    plug(3, [X]);
    input.update();
    expect(input.padCount).toBe(2);
    expect(DEVICE_ORDER.filter((d) => input.connected(d))).toEqual(['kb-left', 'kb-right', 'pad1', 'pad3']);
    expect(input.device('pad1')).toMatchObject({ action: true, cycle: false, moveX: 1 });
    expect(input.device('pad3')).toMatchObject({ action: false, cycle: true, moveX: 0 });
    for (const d of ['pad0', 'pad2'] as const) expect(input.device(d)).toMatchObject({ action: false, cycle: false, moveX: 0, moveY: 0 });
  });

  test('0번이 생기거나 빠져도 1번·3번의 조작은 그대로다', () => {
    const one = plug(1);
    const three = plug(3);
    input.setRoster([['pad1'], ['pad3']]);
    one.axes[0] = -1;
    three.axes[0] = 1;
    const both = () => [input.intent(0).moveX, input.intent(1).moveX];
    input.update();
    expect(both()).toEqual([-1, 1]);
    plug(0).axes[0] = 0.5;
    input.update();
    expect(both()).toEqual([-1, 1]);
    pads[0] = null;
    input.update();
    expect(both()).toEqual([-1, 1]);
  });

  test('목록이 압축되어 와도 칸이 아니라 index로 구분하고, connected가 false면 끊긴 것으로 본다', () => {
    const pad = plug(2, [A]);
    pads = [pad];
    input.update();
    expect(input.device('pad2').action).toBe(true);
    expect(input.connected('pad0')).toBe(false);
    pad.connected = false;
    input.update();
    expect(input.connected('pad2')).toBe(false);
    expect(input.device('pad2').action).toBe(false);
  });
});

describe('PT-6 눌린 채 넘어온 버튼', () => {
  test('단계가 바뀔 때 눌려 있던 키와 버튼은 여섯 기기 모두 뗄 때까지 무시한다', () => {
    const codes = ['KeyF', 'KeyD', 'Space', 'Slash', 'ArrowRight', 'Enter'];
    const press = (down: boolean) => {
      for (const code of codes) keyboard[down ? 'down' : 'up'](code);
      for (const i of [0, 1, 2, 3]) plug(i, down ? [A, START, RIGHT] : []);
      input.update();
    };
    const all = { ...IDLE, moveX: 1, action: true, runHeld: true, runPressed: true };
    press(true);
    for (const d of DEVICE_ORDER) expect(input.device(d), d).toEqual(all);
    input.resetHeld();
    for (let i = 0; i < 3; i++) {
      input.update();
      for (const d of DEVICE_ORDER) expect(input.device(d), `${d} 누르고 있음`).toEqual(IDLE);
    }
    press(false);
    press(true);
    for (const d of DEVICE_ORDER) expect(input.device(d), `${d} 다시 누름`).toEqual(all);
  });

  test('명단에 없는 패드가 눌린 채 나타나면 새로 누른 것으로 본다', () => {
    input.update();
    plug(2, [A]);
    input.update();
    expect(input.device('pad2').action).toBe(true);
    input.update();
    expect(input.device('pad2').action, '한 번만').toBe(false);
  });

  test('명단에 있는 패드가 눌린 채 돌아오면 그 버튼은 뗄 때까지 무시한다', () => {
    const pad = plug(1);
    input.setRoster([['kb-left'], ['pad1']]);
    input.update();
    pads[1] = null;
    input.update();
    expect(input.intent(1)).toMatchObject({ moveX: 0, runHeld: false });
    pad.buttons[A].pressed = true;
    pad.buttons[START].pressed = true;
    pad.axes[0] = 1;
    pads[1] = pad;
    input.update();
    expect(input.intent(1)).toMatchObject({ action: false, runHeld: false, moveX: 1 });
    pad.buttons[A].pressed = false;
    input.update();
    pad.buttons[A].pressed = true;
    input.update();
    expect(input.intent(1)).toMatchObject({ action: true, runHeld: false });
  });

  test('마지막 기회가 열릴 때 누르고 있던 작동 키는 뗄 때까지 세지 않고, 걷기와 다른 키는 그대로다', () => {
    const pad = plug(0, [START]);
    pad.axes[0] = 1;
    keyboard.down('Space');
    keyboard.down('KeyD');
    keyboard.down('KeyR');
    input.update();
    expect([input.device('kb-left').runHeld, input.device('pad0').runHeld]).toEqual([true, true]);
    input.ignoreHeldRun();
    input.update();
    expect(input.device('kb-left')).toMatchObject({ runHeld: false, moveX: 1, cycleHeld: true });
    expect(input.device('pad0')).toMatchObject({ runHeld: false, moveX: 1 });
    keyboard.up('Space');
    pad.buttons[START].pressed = false;
    input.update();
    keyboard.down('Space');
    pad.buttons[START].pressed = true;
    input.update();
    expect([input.device('kb-left').runHeld, input.device('pad0').runHeld], '다시 누르면 셈').toEqual([true, true]);
  });

  test('이어받을 때 누른 A는 뗄 때까지 다시 나오지 않는다', () => {
    const pad = plug(0, [A]);
    input.update();
    expect(input.device('pad0').action).toBe(true);
    input.releaseUntilUp('pad0');
    input.setRoster([['pad0']]);
    expect(input.intent(0).action).toBe(false);
    input.update();
    expect(input.intent(0).action).toBe(false);
    pad.buttons[A].pressed = false;
    input.update();
    pad.buttons[A].pressed = true;
    input.update();
    expect(input.intent(0).action).toBe(true);
  });
});

describe('PT-5 명단에 따른 입력', () => {
  test('끊긴 프레임부터 기울이던 스틱과 누르던 Start가 풀린다', () => {
    const pad = plug(1);
    pad.axes = [1, 0, 0, 0];
    input.setRoster([['kb-left'], ['pad1']]);
    input.update();
    pad.buttons[START].pressed = true;
    input.update();
    expect(input.intent(1)).toMatchObject({ moveX: 1, runHeld: true, runPressed: true });
    pads[1] = null;
    input.update();
    expect(input.intent(1)).toEqual(IDLE);
  });

  test('명단에 없는 기기의 입력은 플레이어에게 가지 않는다', () => {
    input.setRoster([['kb-left']]);
    keyboard.down('Slash');
    keyboard.down('ArrowRight');
    input.update();
    expect(input.intent(0)).toMatchObject({ action: false, moveX: 0 });
    expect(input.intent(1)).toMatchObject({ action: false, moveX: 0 });
    expect(input.device('kb-right')).toMatchObject({ action: true, moveX: 1 });
  });

  test('한 자리에 기기가 둘이면 합치고, 대각선 속도는 1을 넘지 않는다', () => {
    const pad = plug(0);
    input.setRoster([['kb-left', 'pad0']]);
    pad.axes = [0.5, 0, 0, 0];
    input.update();
    expect(input.intent(0).moveX).toBe(0.5);
    keyboard.down('KeyA');
    keyboard.down('KeyW');
    input.update();
    const i = input.intent(0);
    expect(Math.sign(i.moveX)).toBe(-1);
    expect(Math.hypot(i.moveX, i.moveY)).toBeCloseTo(1, 9);
    pad.buttons[START].pressed = true;
    input.update();
    expect(input.intent(0).runHeld).toBe(true);
  });

  test('마지막으로 쓴 기기를 기억하고 지울 수 있다', () => {
    const pad = plug(0);
    keyboard.down('KeyF');
    input.update();
    keyboard.up('KeyF');
    input.update();
    pad.buttons[A].pressed = true;
    input.update();
    expect(input.usedAt('pad0')).toBeGreaterThan(input.usedAt('kb-left'));
    expect(input.usedAt('kb-left')).toBeGreaterThan(0);
    expect(input.usedAt('kb-right')).toBe(0);
    input.forgetUse();
    expect(input.usedAt('pad0')).toBe(0);
  });

  test('창이 포커스를 잃으면 눌린 키만 풀린다', () => {
    input.setRoster([['kb-left']]);
    keyboard.down('KeyD');
    input.update();
    expect(input.intent(0).moveX).toBe(1);
    keyboard.handlers.get('blur')?.({ code: '', repeat: false, preventDefault: () => undefined });
    input.update();
    expect(input.intent(0).moveX).toBe(0);
    keyboard.down('KeyD');
    input.update();
    expect(input.intent(0).moveX).toBe(1);
  });
});

describe('PT-14 키 이름', () => {
  test('기기 순서로 모으고 패드는 한 번만 적는다', () => {
    expect(keyNames(['pad3', 'kb-left', 'pad1'], 'run')).toEqual(['Space', 'Start']);
    expect(keyNames(['pad0', 'kb-right', 'kb-left', 'pad1'], 'place')).toEqual(['F', '/', 'A']);
    expect(keyNames(['pad2'], 'cycle')).toEqual(['X']);
  });
});
