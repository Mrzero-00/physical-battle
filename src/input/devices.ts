// 입력 기기 표 (키보드 둘·패드 넷의 이름, 키 배치, 화면에 적는 키 이름)
export type DeviceId = 'kb-left' | 'kb-right' | 'pad0' | 'pad1' | 'pad2' | 'pad3';

export type KeyAction = 'move' | 'place' | 'rotate' | 'cycle' | 'freeze' | 'run';

export interface KeyMap {
  up: string;
  down: string;
  left: string;
  right: string;
  action: string;
  rotLeft: string;
  rotRight: string;
  cycle: string;
  freeze: string;
  run: string[];
}

export interface DeviceDef {
  label: string;
  keys: KeyMap | null;
  pad: number | null;
  names: Record<KeyAction, string>;
  caps: Partial<Record<KeyAction, string[]>>;
}

const PAD_NAMES: Record<KeyAction, string> = { move: '왼스틱', place: 'A', rotate: 'LB / RB', cycle: 'X', freeze: 'Y', run: 'Start' };

function pad(index: number): DeviceDef {
  return { label: `패드 ${index + 1}`, keys: null, pad: index, names: PAD_NAMES, caps: { rotate: ['LB', 'RB'] } };
}

export const DEVICES: Record<DeviceId, DeviceDef> = {
  'kb-left': {
    label: '키보드 왼쪽',
    keys: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', action: 'KeyF', rotLeft: 'KeyQ', rotRight: 'KeyE', cycle: 'KeyR', freeze: 'KeyC', run: ['Space'] },
    pad: null,
    names: { move: 'W A S D', place: 'F', rotate: 'Q / E', cycle: 'R', freeze: 'C', run: 'Space' },
    caps: { move: ['W', 'A', 'S', 'D'], rotate: ['Q', 'E'] },
  },
  'kb-right': {
    label: '키보드 오른쪽',
    keys: {
      up: 'ArrowUp',
      down: 'ArrowDown',
      left: 'ArrowLeft',
      right: 'ArrowRight',
      action: 'Slash',
      rotLeft: 'Comma',
      rotRight: 'Period',
      cycle: 'Semicolon',
      freeze: 'Quote',
      run: ['Enter', 'NumpadEnter'],
    },
    pad: null,
    names: { move: '방향키', place: '/', rotate: ', / .', cycle: ';', freeze: "'", run: 'Enter' },
    caps: { move: ['↑', '←', '↓', '→'], rotate: [',', '.'] },
  },
  pad0: pad(0),
  pad1: pad(1),
  pad2: pad(2),
  pad3: pad(3),
};

export const DEVICE_ORDER: DeviceId[] = ['kb-left', 'kb-right', 'pad0', 'pad1', 'pad2', 'pad3'];

export function sortDevices(devices: DeviceId[]): DeviceId[] {
  return DEVICE_ORDER.filter((d) => devices.includes(d));
}

export function keysOf(device: DeviceId, action: KeyAction): string[] {
  return DEVICES[device].caps[action] ?? [DEVICES[device].names[action]];
}

export function keyNames(devices: DeviceId[], action: KeyAction): string[] {
  return [...new Set(sortDevices(devices).map((d) => DEVICES[d].names[action]))];
}
