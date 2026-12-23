// 색 팔레트 (장면·가구·부품·캐릭터·상태·연출·클립 글자 색의 단일 출처)
import type { FurnitureGroup } from '../sim/data/room';
import type { PartKind } from '../sim/data/parts';

export interface Tone {
  main: string;
  accent: string;
}

export const SCENE_COLORS = {
  background: '#dccbff',
  floor: '#ffca8d',
  rug: '#ffd65a',
  rugRing: '#ffffff',
  wallBack: '#93d9fd',
  wallLeft: '#8fd3fa',
  trim: '#ffffff',
  windowFrame: '#ffffff',
  windowGlass: '#c9f1ff',
  cloud: '#ffffff',
  star: '#ffb200',
  starFrame: '#ffffff',
} as const;

export const FURNITURE_COLORS: Record<FurnitureGroup, Tone> = {
  bookshelf: { main: '#ffaa3c', accent: '#e8892a' },
  sofa: { main: '#5a78ff', accent: '#8ea2ff' },
  coffee_table: { main: '#ff8cbe', accent: '#ffffff' },
  side_table: { main: '#8cdc5a', accent: '#ffffff' },
  armchair: { main: '#f05aa0', accent: '#ff94c4' },
  tv_stand: { main: '#a06eff', accent: '#c7a8ff' },
};

export const BOOK_SPINES = ['#6b3ff0', '#36a8ff', '#86e03d', '#ff4fb0', '#14deca', '#ffffff', '#ff743d'];

export const PART_COLORS: Record<PartKind, Tone> = {
  bowling_ball: { main: '#6b3ff0', accent: '#1f1440' },
  ping_pong_ball: { main: '#ff4fb0', accent: '#ffffff' },
  domino_set: { main: '#36a8ff', accent: '#ffffff' },
  ramp: { main: '#86e03d', accent: '#ffffff' },
  plank: { main: '#d6965a', accent: '#a8683a' },
  book: { main: '#c83278', accent: '#fff4dc' },
  seesaw: { main: '#2ed18a', accent: '#ffffff' },
  spring_pad: { main: '#2f6bff', accent: '#ffffff' },
  fan: { main: '#4fe3ff', accent: '#ffffff' },
  toy_car: { main: '#1ec83c', accent: '#ffffff' },
  squeaky_duck: { main: '#ffb200', accent: '#ff7a1f' },
  cat: { main: '#e05a00', accent: '#fff1dc' },
};

export const FIXTURE_COLORS: Record<string, Tone> = {
  chute: { main: '#ff9ad5', accent: '#ffffff' },
};

export const DEFAULT_FIXTURE: Tone = { main: '#ff9ad5', accent: '#ffffff' };

export const PROP_COLORS = {
  pajama: '#8ec5ff',
  pajamaButton: '#ffffff',
  skin: '#ffd2a8',
  nose: '#ff9d9d',
  beard: '#ffffff',
  cap: '#6f8cff',
  capStripe: '#ffffff',
  bubble: '#bfeaff',
  wax: '#fff4dc',
  waxDrip: '#ffffff',
  candleDish: '#ff4fb0',
  flame: '#ffb338',
  flameGlow: '#ff8a1f',
  smoke: '#b9b3c9',
  tvBody: '#2f3446',
  tvScreenOff: '#1d2030',
  tvScreenOn: '#7fe3ff',
  tvFace: '#1f1440',
  tvButton: '#ff3b4e',
  tvButtonBase: '#ffffff',
  tire: '#2b2540',
} as const;

export const PLAYER_COLORS: [string, string, string, string] = ['#ff743d', '#14deca', '#c251ff', '#58e629'];

export const FACE_COLORS = {
  white: '#ffffff',
  pupil: '#2b2540',
  shine: '#ffffff',
  cheek: '#ff8296',
  mouthInside: '#7a1f3d',
  belly: '#fff7ec',
  shoe: '#2b2540',
  hand: '#ffffff',
} as const;

export const HELMET_COLORS: Tone = { main: '#ffd23c', accent: '#ffffff' };

export const STATUS_COLORS = {
  pick: '#fff200',
  reject: '#f01e3c',
  glow: '#fff200',
} as const;

export const FX_COLORS = {
  confetti: ['#ff743d', '#14deca', '#ffd65a', '#6b3ff0', '#ff4fb0', '#86e03d', '#36a8ff', '#ffffff'],
  dust: '#fff3e2',
  breath: '#ffffff',
} as const;

export const CLIP_COLORS = {
  plate: '#ffffff',
  lift: 'rgba(43, 37, 64, 0.22)',
  ink: '#2b2540',
  muted: '#665c82',
  ok: '#0b7d55',
  danger: '#d81b43',
  gold: '#ffc21f',
  noStar: '#d9cdf2',
  help: '#6b3ff0',
  sleep: '#4a55b8',
} as const;

export const LIGHT_COLORS = {
  sky: '#ffffff',
  ground: '#ffdcb0',
  sun: '#fff3dc',
  fill: '#fff8ff',
} as const;

export const LIGHT_LEVELS = { environment: 0.25, hemisphere: 1.05, sun: 1.5, fill: 0.6, shadow: 0.7 };
