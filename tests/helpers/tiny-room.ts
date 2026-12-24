// 가짜 방 (거실과 크기·이름·소품 순서가 모두 다른 6×5 m 방, 소품이 단추 하나뿐인 방, 거기서 하는 목표)
import { GOALS, type GoalDef } from '../../src/sim/data/goals';
import { PART_ORDER } from '../../src/sim/data/parts';
import { box, type RoomDef } from '../../src/sim/data/room';
import { vec } from '../../src/sim/math';

export const TINY_ROOM = {
  minX: -3,
  maxX: 3,
  minZ: -2.5,
  maxZ: 2.5,
  wallHeight: 2.2,
  ceiling: 3.5,
  maxBase: 1.2,
  maxTop: 1.5,
  furniture: [
    { id: 'counter', group: 'side_table', look: 'drawer', label: '작업대', box: box(-1, 0, -2.5, 0, 0.6, -1.75), surface: true },
    { id: 'stool', group: 'armchair', look: 'soft', label: '의자', box: box(1.75, 0, -1, 2.75, 0.4, 0), surface: true },
    { id: 'bench', group: 'coffee_table', look: 'table', label: '탁자', box: box(0.75, 0, 0.75, 1.75, 0.45, 1.5), surface: true },
    { id: 'rack', group: 'bookshelf', look: 'shelf', label: '선반', box: box(2.5, 0, 1, 3, 1.3, 2), surface: true },
    { id: 'desk', group: 'tv_stand', look: 'tvStand', label: '받침', box: box(-3, 0, 0.5, -2.4, 0.4, 1.7), surface: true },
    { id: 'screen', group: 'tv_stand', look: 'tv', label: '화면', box: box(-2.95, 0.4, 0.6, -2.8, 1.1, 1.6), surface: false },
  ],
  keepOut: [box(-0.7, 0.6, -2.3, -0.3, 1.1, -1.9), box(1.85, 0.4, -0.9, 2.65, 1.7, -0.1), box(-2.4, 0, 0.8, -2.1, 0.5, 1.4)],
  props: {
    bell: {
      kind: 'button',
      look: 'tv',
      label: '초인종',
      button: box(-2.4, 0.1, 0.9, -2.3, 0.35, 1.3),
      sensor: box(-2.42, 0, 0.8, -2.15, 0.5, 1.4),
      mark: vec(-2.27, 0.02, 1.1),
      view: [vec(-2.3, 0.22, 1.1), vec(-2.8, 1.1, 0.6)],
    },
    guard: {
      kind: 'sleeper',
      look: 'grandpa',
      label: '경비원',
      center: vec(2.25, 1, -0.5),
      head: vec(2.25, 1.4, -0.5),
      radius: 0.3,
      halfHeight: 0.28,
      rot: 12,
      mark: vec(2.25, 0.41, -0.5),
      view: [vec(2.25, 1.4, -0.5), vec(2.25, 2, -0.5)],
    },
    lamp: {
      kind: 'flame',
      look: 'candle',
      label: '등불',
      base: vec(-0.5, 0.6, -2.1),
      radius: 0.06,
      halfHeight: 0.18,
      mark: vec(-0.5, 0.6, -2.1),
      view: [vec(-0.5, 1.05, -2.1), vec(-0.5, 0.6, -2.1)],
    },
  },
  decor: [],
  spawns: [vec(-1.5, 0, 0.25), vec(-0.25, 0, 0.25), vec(-1.5, 0, 1.75), vec(-0.25, 0, 1.75)],
  titleSpots: [vec(-1.75, 0, 2), vec(-0.75, 0, 1.25), vec(0.25, 0, 0.5), vec(1.25, 0, -0.25)],
  spectatorHomes: [vec(-1.9, 0, 2.1), vec(-0.9, 0, 2.1), vec(0.1, 0, 2.1), vec(1.1, 0, 2.1)],
} satisfies RoomDef;

export const BELL_ROOM: RoomDef = { ...TINY_ROOM, props: { bell: TINY_ROOM.props.bell } };

export function tinyGoal(target: string, starter: GoalDef['starter'], room: RoomDef = TINY_ROOM): GoalDef {
  return { ...GOALS[0], room, target, starter, fixtures: [], budget: Object.fromEntries(PART_ORDER.map((kind) => [kind, 4])) };
}
