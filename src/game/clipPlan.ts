// 클립에 담을 구간 계산 (시작·끝 틱과 예상 길이)
import { QUIET_HOLD, SLOW_MO_TICKS, TICK_RATE, type RunOutcome } from '../sim/run';

export const SLOW_MO_RATE = 0.25;
export const CARD_SECONDS = 1.8;
const BEFORE_GOAL = 6 * TICK_RATE;
const BEFORE_FAIL = 8.5 * TICK_RATE;
const AFTER_LAST = 1.5 * TICK_RATE;
const LONGEST_WAIT = 5 * TICK_RATE;
const BEFORE_HELP = 2 * TICK_RATE;
const STRETCH = 5 * TICK_RATE;

export interface ClipPlan {
  from: number;
  to: number;
  seconds: number;
}

type ClipSource = Pick<RunOutcome, 'successTick' | 'endTick' | 'chain' | 'nudges'>;

export function planClip({ successTick, endTick, chain, nudges }: ClipSource): ClipPlan {
  const help = nudges.at(-1)?.tick ?? -Infinity;
  const last = Math.max(chain.at(-1)?.tick ?? 0, help);
  const to = successTick === null ? Math.min(endTick, Math.max(last + AFTER_LAST, Math.min(endTick - QUIET_HOLD, last + LONGEST_WAIT))) : endTick;
  const base = Math.max(0, successTick === null ? to - BEFORE_FAIL : successTick - BEFORE_GOAL);
  const early = help - BEFORE_HELP;
  const from = early < base && early >= base - STRETCH ? Math.max(0, early) : base;
  const slow = successTick === null ? 0 : (SLOW_MO_TICKS * (1 / SLOW_MO_RATE - 1)) / TICK_RATE;
  return { from, to, seconds: (to - from) / TICK_RATE + slow + CARD_SECONDS };
}
