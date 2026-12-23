// 참가 명단 규칙 (참가·나가기·시작, 번호 당기기, 빠른 시작, 끊긴 자리 이어받기)
import { DEVICES, DEVICE_ORDER, type DeviceId } from '../input/devices';

export const MAX_PLAYERS = 4;

export interface Slot {
  devices: DeviceId[];
}

export interface LobbyPress {
  leave: boolean;
  join: boolean;
  start: boolean;
}

export interface LobbyResult {
  roster: Slot[];
  joined: number[];
  left: number;
  rejected: boolean;
  start: boolean;
}

export type IsConnected = (device: DeviceId) => boolean;

export function slotConnected(slot: Slot, connected: IsConnected): boolean {
  return slot.devices.some(connected);
}

export function rosterDevices(roster: Slot[]): DeviceId[] {
  return roster.flatMap((s) => s.devices);
}

export function quickRoster(players: 1 | 2): Slot[] {
  const slots: Slot[] = [{ devices: ['kb-left', 'pad0'] }, { devices: ['kb-right', 'pad1'] }];
  return slots.slice(0, players);
}

export function updateLobby(current: Slot[], press: (device: DeviceId) => LobbyPress, connected: IsConnected, ready: boolean): LobbyResult {
  const present = current.filter((s) => slotConnected(s, connected));
  const member = new Set(rosterDevices(present));
  const leaving = new Set(DEVICE_ORDER.filter((d) => member.has(d) && press(d).leave));
  const roster = present.filter((s) => !s.devices.some((d) => leaving.has(d)));
  const empty = roster.length === 0;
  const joined: number[] = [];
  let rejected = false;
  let start = false;
  for (const device of DEVICE_ORDER) {
    if (leaving.has(device) || !connected(device)) continue;
    const p = press(device);
    if (member.has(device)) {
      start ||= p.start;
      continue;
    }
    if (!p.join && !p.start) continue;
    if (roster.length >= MAX_PLAYERS) {
      rejected = true;
      continue;
    }
    joined.push(roster.length);
    roster.push({ devices: [device] });
    if (!p.join && empty) start = true;
  }
  return { roster, joined, left: present.length - (roster.length - joined.length), rejected, start: start && ready };
}

export function keepLastUsed(roster: Slot[], connected: IsConnected, usedAt: (device: DeviceId) => number): Slot[] {
  return roster
    .map((s) => s.devices.filter(connected))
    .filter((devices) => devices.length > 0)
    .map((devices) => {
      const rank = (d: DeviceId) => usedAt(d) * 2 + (DEVICES[d].keys ? 1 : 0);
      return { devices: [devices.reduce((best, d) => (rank(d) > rank(best) ? d : best))] };
    });
}

export function takeOver(roster: Slot[], device: DeviceId, connected: IsConnected): number {
  if (DEVICES[device].pad === null || rosterDevices(roster).includes(device)) return -1;
  return roster.findIndex((s) => !slotConnected(s, connected));
}
