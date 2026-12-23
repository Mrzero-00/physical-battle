// 클립에 담을 구간 계산 (시작·끝 틱, 기다림 빨리 감기, 예상 길이)
import { QUIET_HOLD, SLOW_MO_TICKS, TICK_RATE, type RunOutcome } from '../sim/run';

export const SLOW_MO_RATE = 0.25;
export const CARD_SECONDS = 1.8;
const BEFORE_GOAL = 6 * TICK_RATE;
const BEFORE_FAIL = 8.5 * TICK_RATE;
const AFTER_LAST = 1.5 * TICK_RATE;
const LONGEST_WAIT = 5 * TICK_RATE;
const BEFORE_HELP = 2 * TICK_RATE;
const STRETCH = 5 * TICK_RATE;
const FAST = TICK_RATE;
const WORTH_FAST = 2.5 * TICK_RATE;

export interface ClipPlan {
  from: number;
  to: number;
  fast: [from: number, to: number] | null;
  seconds: number;
}

type ClipSource = Pick<RunOutcome, 'successTick' | 'endTick' | 'chain' | 'nudges'>;

export function planClip({ successTick, endTick, chain, nudges }: ClipSource): ClipPlan {
  const help = nudges.at(-1)?.tick ?? -Infinity;
  const last = Math.max(chain.at(-1)?.tick ?? 0, help);
  const to = successTick === null ? Math.min(endTick, Math.max(last + AFTER_LAST, Math.min(endTick - QUIET_HOLD, last + LONGEST_WAIT))) : endTick;
  const goal = successTick ?? to;
  const before = successTick === null ? BEFORE_FAIL : BEFORE_GOAL;
  const early = help - BEFORE_HELP;
  const quiet = Math.max(0, ...[...chain, ...nudges].map((x) => x.tick).filter((tick) => tick < help)) + AFTER_LAST;
  const spare = before - (goal - early) - FAST;
  const fast: ClipPlan['fast'] = early - quiet > WORTH_FAST && spare >= TICK_RATE ? [quiet, early] : null;
  const base = goal - before;
  const start = fast ? quiet - spare : early < base && early >= base - STRETCH ? early : base;
  const from = Math.max(0, start);
  const shown = to - from - (fast ? early - quiet - FAST : 0);
  const slow = successTick === null ? 0 : SLOW_MO_TICKS * (1 / SLOW_MO_RATE - 1);
  return { from, to, fast, seconds: (shown + slow) / TICK_RATE + CARD_SECONDS };
}

export function paceAt({ fast, to }: ClipPlan, tick: number): { rate: number; until: number } {
  if (!fast || tick >= fast[1]) return { rate: 1, until: to };
  return tick < fast[0] ? { rate: 1, until: fast[0] } : { rate: (fast[1] - fast[0]) / FAST, until: fast[1] };
}
