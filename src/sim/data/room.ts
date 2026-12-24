// 방 데이터의 형식 (바닥 범위·높이 제한·가구·소품·장식·서는 자리)과 모든 방에 같은 값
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
  surface: boolean;
  look: 'shelf' | 'drawer' | 'table' | 'soft' | 'tvStand' | 'tv';
}

interface PropBase {
  label: string;
  mark: Vec3;
  view: Vec3[];
}

export interface FlameDef extends PropBase {
  kind: 'flame';
  look: 'candle';
  base: Vec3;
  radius: number;
  halfHeight: number;
}

export interface SleeperDef extends PropBase {
  kind: 'sleeper';
  look: 'grandpa';
  center: Vec3;
  head: Vec3;
  radius: number;
  halfHeight: number;
  rot: number;
}

export interface ButtonDef extends PropBase {
  kind: 'button';
  look: 'tv';
  button: Box3;
  sensor: Box3;
}

export type PropDef = FlameDef | SleeperDef | ButtonDef;

export interface DecorDef {
  look: 'rug' | 'window' | 'star';
  at: Vec3;
}

export interface RoomDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  wallHeight: number;
  ceiling: number;
  maxBase: number;
  maxTop: number;
  furniture: FurnitureDef[];
  keepOut: Box3[];
  props: Record<string, PropDef>;
  decor: DecorDef[];
  spawns: Vec3[];
  titleSpots: Vec3[];
  spectatorHomes: Vec3[];
}

export const FURNITURE_GROUPS: { group: FurnitureGroup; label: string }[] = [
  { group: 'bookshelf', label: '책장' },
  { group: 'sofa', label: '소파' },
  { group: 'coffee_table', label: '커피 테이블' },
  { group: 'side_table', label: '사이드 테이블' },
  { group: 'armchair', label: '안락의자' },
  { group: 'tv_stand', label: 'TV 받침' },
];

export const NOISE_RADIUS = 3.0;

export function box(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Box3 {
  return { min: vec(minX, minY, minZ), max: vec(maxX, maxY, maxZ) };
}
