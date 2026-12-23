// 결과 화면 입력 규칙 (잠깐 잠그기, 계속·리플레이·클립은 누르면 바로, 건너뛰기는 길게)
import type { PlayerIntent } from '../input/Input';

export const RESULT_LOCK = 0.5;
export const HOLD_TO_SKIP = 0.6;

export type ResultAction = 'continue' | 'replay' | 'clip' | 'skip';

type ResultIntent = Pick<PlayerIntent, 'runPressed' | 'action' | 'freeze' | 'cycleHeld'>;

export class ResultKeys {
  lock = 0;
  private held: number[] = [];

  constructor(private readonly ignoreHeldKeys: () => void) {}

  get gauge(): number {
    return Math.min(1, Math.max(0, ...this.held) / HOLD_TO_SKIP);
  }

  open(): void {
    this.lock = RESULT_LOCK;
    this.held = [];
  }

  update(dt: number, intents: ResultIntent[], canSkip: boolean): ResultAction | null {
    if (this.lock > 0) {
      this.lock = Math.max(0, this.lock - dt);
      if (this.lock === 0) this.ignoreHeldKeys();
      return null;
    }
    this.held = intents.map((intent, i) => (canSkip && intent.cycleHeld ? (this.held[i] ?? 0) + dt : 0));
    for (const [i, intent] of intents.entries()) {
      if (intent.runPressed) return 'continue';
      if (intent.action) return 'replay';
      if (intent.freeze) return 'clip';
      if (this.held[i] >= HOLD_TO_SKIP) return 'skip';
    }
    return null;
  }
}
