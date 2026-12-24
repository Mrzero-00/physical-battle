// 목표 데이터 (방·시작 물체·고정 소품·판정 대상·부품 예산·별 조건)
import { type Vec3, vec } from '../math';
import { LIVING_ROOM } from './livingRoom';
import type { PartKind, ShapeDef } from './parts';
import type { RoomDef } from './room';

export type GoalId = 'candle_out' | 'wake_grandpa' | 'tv_on';

export type BonusRule =
  | { type: 'bodyInChain'; label: string }
  | { type: 'maxParts'; max: number; label: string }
  | { type: 'minDevices'; min: number; label: string };

export interface StarterDef {
  kind: PartKind;
  position: Vec3;
  rot: number;
  velocity: Vec3 | null;
}

export interface FixtureDef {
  id: string;
  label: string;
  color: string;
  position: Vec3;
  rot: number;
  shape: ShapeDef;
  halfX: number;
  halfZ: number;
  height: number;
}

export interface GoalDef {
  id: GoalId;
  title: string;
  description: string;
  hint: string;
  room: RoomDef;
  target: string;
  starter: StarterDef;
  fixtures: FixtureDef[];
  budget: Partial<Record<PartKind, number>>;
  stepTarget: number;
  bonus: BonusRule;
  buildSeconds: number;
  repairSeconds: number;
}

export const GOALS: GoalDef[] = [
  {
    id: 'candle_out',
    title: '촛불 끄기',
    description: '책장 위 볼링공으로 시작해서 사이드 테이블의 촛불을 꺼 주세요.',
    hint: '선풍기 바람, 부딪히기, 쓰러뜨리기 — 방법은 자유예요.',
    room: LIVING_ROOM,
    target: 'candle',
    starter: { kind: 'bowling_ball', position: vec(-4.75, 2.0, -2.0), rot: 0, velocity: vec(1.6, 0, 0) },
    fixtures: [],
    budget: { ramp: 2, plank: 2, domino_set: 3, book: 4, spring_pad: 1, fan: 1, ping_pong_ball: 1, seesaw: 1 },
    stepTarget: 4,
    bonus: { type: 'bodyInChain', label: '굳은 몸이 연쇄에 들어가기' },
    buildSeconds: 150,
    repairSeconds: 30,
  },
  {
    id: 'wake_grandpa',
    title: '할아버지 깨우기',
    description: '커피 테이블 위 장난감 자동차로 시작해서 안락의자의 할아버지를 깨워 주세요.',
    hint: '삑 오리, 높은 곳에서 떨어지는 물건, 아니면 직접 툭!',
    room: LIVING_ROOM,
    target: 'grandpa',
    starter: { kind: 'toy_car', position: vec(0, 0.5, -0.5), rot: 18, velocity: null },
    fixtures: [],
    budget: { ramp: 2, plank: 3, domino_set: 3, book: 3, bowling_ball: 1, seesaw: 1, spring_pad: 1, squeaky_duck: 2, cat: 1 },
    stepTarget: 4,
    bonus: { type: 'maxParts', max: 4, label: '부품 4개 이하로 성공' },
    buildSeconds: 150,
    repairSeconds: 30,
  },
  {
    id: 'tv_on',
    title: 'TV 켜기',
    description: '미끄럼틀의 공으로 시작해서 TV 받침의 빨간 버튼을 눌러 주세요.',
    hint: '공이 그냥 굴러가면 버튼을 비껴가요. 방향을 바꿔 보세요.',
    room: LIVING_ROOM,
    target: 'tv_button',
    starter: { kind: 'bowling_ball', position: vec(4.7, 0.86, 2.75), rot: 0, velocity: vec(-0.5, 0, 0) },
    fixtures: [
      {
        id: 'chute',
        label: '미끄럼틀',
        color: '#9b7fd1',
        position: vec(4.25, 0, 2.75),
        rot: 12,
        shape: { type: 'wedge', halfLength: 0.75, halfWidth: 0.3, height: 1.0 },
        halfX: 0.75,
        halfZ: 0.3,
        height: 1.0,
      },
    ],
    budget: { ramp: 2, plank: 3, domino_set: 3, book: 3, toy_car: 1, fan: 1, ping_pong_ball: 1, spring_pad: 1, squeaky_duck: 1, cat: 1 },
    stepTarget: 5,
    bonus: { type: 'minDevices', min: 2, label: '장치 2개 이상 작동' },
    buildSeconds: 150,
    repairSeconds: 30,
  },
];
