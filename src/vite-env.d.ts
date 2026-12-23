// Vite 환경·게임 진단/테스트 훅 전역 타입
/// <reference types="vite/client" />

interface ThreeGameGhostDiag {
  gx: number;
  gz: number;
  yMm: number;
  valid: boolean;
  state: string;
  reason: string | null;
}

interface ThreeGameDiagnostics {
  frame: number;
  elapsed: number;
  score: number;
  targetScore: number;
  complete: boolean;
  player: { position: { x: number; y: number; z: number }; speed: number };
  renderer: { calls: number; triangles: number; geometries: number; textures: number };
  canvas: { clientWidth: number; clientHeight: number; width: number; height: number; dpr: number };
  phase: string;
  mode: number;
  goalIndex: number;
  goalId: string;
  simReady: boolean;
  simError: string | null;
  buildTimeLeft: number;
  timeScale: number;
  slowMoShown: boolean;
  party: { player: number; devices: string[]; connected: boolean }[];
  camera: {
    mode: string;
    roomBounds: { minX: number; maxX: number; minY: number; maxY: number };
    floor: Record<'left' | 'front' | 'right', { x: number; y: number }>;
  };
  players: { position: { x: number; z: number }; frozen: string | null; selectedPart: string | null; rot: number; nudge: import('./sim/nudge').NudgeResult | null; aim: number | null; ghost: ThreeGameGhostDiag | null }[];
  placementCount: number;
  budgetLeft: Record<string, number>;
  layout: import('./sim/layout').Layout;
  run: {
    tick: number;
    success: boolean;
    reason: string | null;
    stages: number;
    chain: string[];
    breakPoint: string | null;
    nudges: import('./sim/nudge').NudgeRecord[];
    lastChance: number | null;
    hash: string | null;
    stars: number | null;
  } | null;
  guide: { hints: (import('./game/guide').Hint | null)[]; path: 'loop' | 'line' | null; ghost: { x: number; y: number } | null };
  resultLock: number;
  replay: { active: boolean; hash: string | null; matches: boolean | null };
  clip: import('./game/clipStudio').ClipDiagnostics;
  session: { totalStars: number; goals: Record<string, unknown>[] };
  audio: import('./audio/Sfx').AudioCounts;
  gamepads: number;
  art: import('./render/Stage').ArtState;
}

interface ThreeGameTestHooks {
  seed(value: number): void | Promise<void>;
  setState(name: string): { state: string } | Promise<{ state: string }>;
  setPausedForScreenshot(paused: boolean): void | Promise<void>;
  setReducedMotion(enabled: boolean): void | Promise<void>;
  hideDebugUi(hidden: boolean): void | Promise<void>;
  loadLayout(layout: import('./sim/layout').Layout): { ok: boolean; errors: string[] };
  getLayout(): import('./sim/layout').Layout;
  setTimeScale(scale: number): void;
  setBuildTimeLeft(seconds: number): void;
}

interface Window {
  __THREE_GAME_DIAGNOSTICS__?: ThreeGameDiagnostics;
  __THREE_GAME_TEST_HOOKS__?: ThreeGameTestHooks;
}
