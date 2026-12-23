// 거실 방 데이터 (바닥 범위·가구 그룹·목표물·배치 금지 구역·높이 제한·시작 위치)
import { type Vec3, vec } from '../math';

export interface Box3 {
  min: Vec3;
  max: Vec3;
}

export type FurnitureGroup = 'bookshelf' | 'sofa' | 'coffee_table' | 'side_table' | 'armchair' | 'tv_stand';

export interface FurnitureDef {
  id: string;
  group: FurnitureGroup;
  label: string;
  box: Box3;
  color: string;
  surface: boolean;
}

export const ROOM = {
  minX: -5,
  maxX: 5,
  minZ: -4,
  maxZ: 4,
  wallHeight: 3,
  ceiling: 5,
  maxBase: 2.0,
  maxTop: 3.0,
};

function box(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Box3 {
  return { min: vec(minX, minY, minZ), max: vec(maxX, maxY, maxZ) };
}

export const FURNITURE_GROUPS: { group: FurnitureGroup; label: string }[] = [
  { group: 'bookshelf', label: '책장' },
  { group: 'sofa', label: '소파' },
  { group: 'coffee_table', label: '커피 테이블' },
  { group: 'side_table', label: '사이드 테이블' },
  { group: 'armchair', label: '안락의자' },
  { group: 'tv_stand', label: 'TV 받침' },
];

export const FURNITURE: FurnitureDef[] = [
  { id: 'bookshelf', group: 'bookshelf', label: '책장', box: box(-5, 0, -2.5, -4.5, 2.0, -1.5), color: '#8a5a3c', surface: true },
  { id: 'sofaBack', group: 'sofa', label: '소파 등받이', box: box(-1.5, 0, -4, 1.5, 1.0, -3.5), color: '#6c8ebf', surface: true },
  { id: 'sofaSeat', group: 'sofa', label: '소파', box: box(-1.5, 0, -3.5, 1.5, 0.45, -2.75), color: '#7fa3d6', surface: true },
  { id: 'sofaArmL', group: 'sofa', label: '소파 팔걸이', box: box(-1.75, 0, -4, -1.5, 0.65, -2.75), color: '#6c8ebf', surface: true },
  { id: 'sofaArmR', group: 'sofa', label: '소파 팔걸이', box: box(1.5, 0, -4, 1.75, 0.65, -2.75), color: '#6c8ebf', surface: true },
  { id: 'sideTable', group: 'side_table', label: '사이드 테이블', box: box(3.0, 0, -3.75, 4.0, 0.75, -2.75), color: '#a86b45', surface: true },
  { id: 'coffeeTable', group: 'coffee_table', label: '커피 테이블', box: box(-1.0, 0, -0.75, 1.0, 0.5, 0.25), color: '#c8874f', surface: true },
  { id: 'chairSeat', group: 'armchair', label: '안락의자', box: box(3.25, 0, 0.5, 4.5, 0.45, 1.75), color: '#b5654b', surface: true },
  { id: 'chairBack', group: 'armchair', label: '안락의자 등받이', box: box(4.5, 0, 0.25, 4.75, 1.15, 2.0), color: '#9c5340', surface: true },
  { id: 'chairArmL', group: 'armchair', label: '안락의자 팔걸이', box: box(3.25, 0, 0.25, 4.5, 0.7, 0.5), color: '#9c5340', surface: true },
  { id: 'chairArmR', group: 'armchair', label: '안락의자 팔걸이', box: box(3.25, 0, 1.75, 4.5, 0.7, 2.0), color: '#9c5340', surface: true },
  { id: 'tvStand', group: 'tv_stand', label: 'TV 받침', box: box(-5, 0, 0.75, -4.25, 0.5, 2.25), color: '#5b4a3f', surface: true },
  { id: 'tv', group: 'tv_stand', label: 'TV', box: box(-4.95, 0.5, 0.9, -4.8, 1.3, 2.1), color: '#22252b', surface: false },
];

export const PROPS = {
  candle: { base: vec(3.5, 0.75, -3.25), radius: 0.07, halfHeight: 0.15 },
  grandpa: { center: vec(3.875, 1.05, 1.125), head: vec(3.875, 1.45, 1.125), radius: 0.32, halfHeight: 0.3 },
  tvButton: { button: box(-4.25, 0.1, 1.3, -4.15, 0.35, 1.7), sensor: box(-4.27, 0.0, 1.2, -4.0, 0.5, 1.8) },
};

export const KEEP_OUT: Box3[] = [
  box(3.3, 0.75, -3.45, 3.7, 1.3, -3.05),
  box(3.45, 0.45, 0.7, 4.35, 1.75, 1.55),
  box(-4.25, 0, 1.2, -3.95, 0.5, 1.8),
];

export const NOISE_RADIUS = 3.0;

export const SPAWNS: Vec3[] = [vec(-1.5, 0, 1.75), vec(1.5, 0, 1.75), vec(-1.5, 0, 3.25), vec(1.5, 0, 3.25)];
