// 한국어 DOM 화면 (시작·참가 자리·목표 카드·빌드 HUD·작동 HUD·개입 안내·결과·클립 저장·세션 요약·이름표와 첫 판 안내·라벨)
import { GAME_NAME } from '../brand';
import { DEVICES, DEVICE_ORDER, keyNames, type DeviceId, type KeyAction } from '../input/devices';
import type { GoalDef } from '../sim/data/goals';
import { PARTS, POSES, type PartKind, type PoseKind } from '../sim/data/parts';
import type { NudgeKind, NudgeRecord } from '../sim/nudge';
import type { ChainStep, JudgeReason } from '../sim/run';
import type { Hint } from '../game/guide';
import { MAX_PLAYERS } from '../game/party';
import type { GoalRecord } from '../game/session';
import { TAG_GAP, TagStack, inView, type Box, type Size } from '../render/tagStack';

export type ScreenName = 'title' | 'goal' | 'build' | 'action' | 'clip' | 'result' | 'summary' | 'none';

export const REASON_TEXT: Record<JudgeReason, string> = {
  wind: '선풍기 바람으로 촛불이 꺼졌어요',
  tilt: '촛불이 쓰러졌어요',
  flame: '불꽃을 직접 건드렸어요',
  squeak: '삑! 소리에 할아버지가 깼어요',
  impact: '쿵! 소리에 할아버지가 깼어요',
  touch: '툭 건드려서 할아버지가 깼어요',
  button: 'TV 버튼이 눌렸어요',
};

export interface PlayerPanel {
  device: string;
  lost: boolean;
  kind: PartKind | null;
  left: number;
  rot: number;
  pose: PoseKind | null;
  reason: string | null;
  state: 'place' | 'pick' | 'reject' | null;
}

export interface HeadTag {
  x: number;
  y: number;
  name: string;
  hint: Hint | null;
}

export interface HelperView {
  state: 'near' | 'far' | 'used' | 'frozen' | 'lost';
  keys: [NudgeKind, string[]][];
}

export interface ActionView {
  stages: number;
  chain: ChainStep[];
  nudges: NudgeRecord[];
  banner: boolean;
  helpers: HelperView[];
  lastChance: { seconds: number; gauge: number; stop: string[] } | null;
}

export interface ResultView {
  success: boolean;
  reason: JudgeReason | null;
  stars: number;
  starFlags: [boolean, boolean, boolean];
  penalty: boolean;
  stages: number;
  chain: ChainStep[];
  breakKey: string | null;
  breakLabel: string | null;
  nudges: NudgeRecord[];
  help: 'saved' | 'spoiled' | null;
  goal: GoalDef;
  last: boolean;
  canClip: boolean;
  clipNote: string;
}

function el<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`missing ${selector}`);
  return found;
}

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const ACTION_LABELS: [KeyAction, string][] = [
  ['move', '이동'],
  ['place', '놓기 / 집기'],
  ['rotate', '회전 (굳은 몸도)'],
  ['cycle', '부품·자세 바꾸기'],
  ['freeze', '몸 굳히기 / 풀기'],
  ['run', '작동 (길게)'],
];
const CONTROL_COLUMNS: [DeviceId, string][] = [
  ['kb-left', DEVICES['kb-left'].label],
  ['kb-right', DEVICES['kb-right'].label],
  ['pad0', '패드'],
];

export const NUDGES: Record<NudgeKind, { icon: string; label: string; subject: string }> = {
  puff: { icon: '💨', label: '입김', subject: '입김이' },
  stomp: { icon: '🦶', label: '점프', subject: '점프가' },
  clap: { icon: '👏', label: '박수', subject: '박수가' },
};
const HELPER_NOTES = { used: '썼어요', frozen: '굳음', lost: '연결 끊김' };

const MARK_KEYS: Record<string, string> = { '/': 'mark', ';': 'mark low', ',': 'mark low', '.': 'mark low', "'": 'mark high' };
const JOIN_KEYS = CONTROL_COLUMNS.map(([d]) => (DEVICES[d].pad === null ? DEVICES[d].names.place : `패드 ${DEVICES[d].names.place}`));

function keyCaps(names: string[]): string {
  return names.map((n) => `<kbd>${esc(n)}</kbd>`).join('');
}

function guideHtml({ text, keys, pad }: Hint): string {
  const caps = keys.map((k) => `<kbd class="${MARK_KEYS[k] ?? ''}">${esc(k)}</kbd>`);
  return `<span class="guide${pad ? ' pad' : ''}">${caps.join('')}${esc(text)}</span>`;
}

function starConditions(goal: GoalDef): string[] {
  return ['목표 달성', `연쇄 ${goal.stepTarget}단계 이상`, goal.bonus.label];
}

function budgetChips(goal: GoalDef, left: (kind: PartKind) => number): string {
  return (Object.keys(goal.budget) as PartKind[])
    .map((k) => {
      const n = left(k);
      return `<span class="chip${n <= 0 ? ' empty' : ''}"><b>${PARTS[k].icon}</b>${esc(PARTS[k].label)} <em>×${n}</em></span>`;
    })
    .join('');
}

function chainChips(chain: ChainStep[], nudges: NudgeRecord[], brokenKey: string | null = null): string {
  const steps = chain.map((c) => ({ tick: c.tick, html: `<span class="chip${c.key === brokenKey ? ' broken' : ''}">${c.icon} ${esc(c.label)}</span>` }));
  const helps = nudges.map((n) => ({ tick: n.tick, html: `<span class="chip help p${n.player + 1}">${NUDGES[n.kind].icon} P${n.player + 1} ${NUDGES[n.kind].label}</span>` }));
  return [...steps, ...helps]
    .sort((a, b) => a.tick - b.tick)
    .map((c) => c.html)
    .join('<i>›</i>');
}

export function reasonLine(success: boolean, reason: JudgeReason | null): string {
  return success && reason ? REASON_TEXT[reason] : '연쇄가 목표까지 닿지 못했어요';
}

export function helpLine(help: ResultView['help'], nudges: NudgeRecord[]): string {
  const last = nudges.at(-1);
  if (help === 'spoiled') return '가만히 뒀으면 성공이었어요!';
  return help === 'saved' && last ? `P${last.player + 1}의 ${NUDGES[last.kind].subject} 살렸어요!` : '';
}

function helpCount(r: GoalRecord): string {
  const notes = [r.saves > 0 ? `살림 ${r.saves}` : '', r.spoils > 0 ? `망침 ${r.spoils}` : ''].filter(Boolean);
  return `${r.nudges}${notes.length > 0 ? ` (${notes.join(' · ')})` : ''}`;
}

export class Screens {
  private readonly sections: Record<Exclude<ScreenName, 'none'>, HTMLElement>;
  private readonly labels: HTMLElement;
  private readonly grandpaLabel: HTMLElement;
  private readonly breakLabel: HTMLElement;
  private readonly headTags: HTMLElement[] = [];
  private readonly tagSizes: Size[] = [];
  private readonly tagStack = new TagStack();
  private tagBoxes: (Box | null)[] = [];
  private readonly poseNames: { node: HTMLElement; head: { x: number; y: number } }[] = [];
  private walls: Box[] | null = null;
  private view: Size | null = null;
  private readonly loading: HTMLElement;
  private cache = new Map<string, string>();
  private devices: DeviceId[] = [];
  onQuickStart: (players: 1 | 2) => void = () => {};
  onContinue: () => void = () => {};
  onReplay: () => void = () => {};
  onSkip: () => void = () => {};
  onClip: () => void = () => {};
  onClipStop: () => void = () => {};

  constructor(root: HTMLElement) {
    this.sections = {
      title: el(root, '#screen-title'),
      goal: el(root, '#screen-goal'),
      build: el(root, '#hud-build'),
      action: el(root, '#hud-action'),
      clip: el(root, '#hud-clip'),
      result: el(root, '#screen-result'),
      summary: el(root, '#screen-summary'),
    };
    this.labels = el(root, '#labels');
    this.loading = el(root, '#loading');
    this.grandpaLabel = document.createElement('div');
    this.grandpaLabel.className = 'float-label zzz';
    this.breakLabel = document.createElement('div');
    this.breakLabel.className = 'float-label break';
    this.breakLabel.textContent = '여기서 끊겼어요';
    for (let i = 1; i <= MAX_PLAYERS; i++) {
      const tag = document.createElement('div');
      tag.className = `head-tag p${i}`;
      tag.hidden = true;
      this.headTags.push(tag);
    }
    this.labels.append(this.grandpaLabel, this.breakLabel, ...this.headTags);
    window.addEventListener('resize', this.forgetSizes);
    this.buildSkeletons();
  }

  private buildSkeletons(): void {
    this.sections.title.innerHTML = `
      <div class="title-card">
        <p class="eyebrow">몸까지 부품으로 쓰는 연쇄 장치 파티</p>
        <h1>${GAME_NAME}</h1>
        <ol class="slots" data-ref="t-slots"></ol>
        <p class="title-hint" data-ref="t-hint"></p>
        <div class="quick-buttons">
          <button type="button" data-players="1"><strong>1</strong> 혼자 하기</button>
          <button type="button" data-players="2"><strong>2</strong> 둘이 하기</button>
        </div>
        <table class="controls">
          <thead><tr><th></th>${CONTROL_COLUMNS.map(([, label]) => `<th>${esc(label)}</th>`).join('')}</tr></thead>
          <tbody>${ACTION_LABELS.map(([action, label]) => `<tr><td>${esc(label)}</td>${CONTROL_COLUMNS.map(([d]) => `<td>${esc(DEVICES[d].names[action])}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>`;
    this.sections.title.querySelectorAll<HTMLButtonElement>('[data-players]').forEach((b) =>
      b.addEventListener('click', () => this.onQuickStart(Number(b.dataset.players) === 2 ? 2 : 1)),
    );
    this.sections.goal.innerHTML = `
      <div class="goal-card">
        <p class="eyebrow" data-ref="goal-step"></p>
        <h2 data-ref="goal-title"></h2>
        <p data-ref="goal-desc"></p>
        <p class="hint" data-ref="goal-hint"></p>
        <ol class="stars" data-ref="goal-stars"></ol>
        <div class="tray" data-ref="goal-budget"></div>
        <p class="footer" data-ref="goal-footer"></p>
      </div>`;
    this.sections.build.innerHTML = `
      <div class="goal-chip"><strong data-ref="b-title"></strong><ol class="stars mini" data-ref="b-stars"></ol></div>
      <div class="timer-box"><span data-ref="b-label"></span><strong data-ref="b-time"></strong>
        <div class="gauge"><i data-ref="b-gauge"></i></div><small data-ref="b-keys"></small></div>
      <div class="players" data-ref="b-players"></div>
      <div class="tray" data-ref="b-tray"></div>`;
    this.sections.action.innerHTML = `
      <div class="banner" data-ref="a-banner">작동!</div>
      <div class="stage-count"><span>연쇄</span><strong data-ref="a-stages">0</strong><span>단계</span></div>
      <div class="last-chance" data-ref="a-last" hidden><p><span>마지막 기회!</span><strong data-ref="a-seconds"></strong></p>
        <div class="gauge"><i data-ref="a-gauge"></i></div><small data-ref="a-stop"></small></div>
      <ol class="helpers" data-ref="a-helpers"></ol>
      <div class="chain" data-ref="a-chain"></div>`;
    this.sections.result.innerHTML = `
      <div class="result-card">
        <h2 data-ref="r-head"></h2>
        <p class="reason" data-ref="r-reason"></p>
        <p class="help-line" data-ref="r-help"></p>
        <div class="big-stars" data-ref="r-stars"></div>
        <p class="penalty" data-ref="r-penalty">수리 후 성공: 별 −1</p>
        <p class="stage-line" data-ref="r-stages"></p>
        <div class="chain" data-ref="r-chain"></div>
        <p class="break-line" data-ref="r-break"></p>
        <div class="buttons">
          <button type="button" data-act="continue"></button>
          <button type="button" data-act="replay"></button>
          <button type="button" data-act="clip"></button>
          <button type="button" data-act="skip"></button>
        </div>
        <p class="clip-note" data-ref="r-clip"></p>
      </div>`;
    this.sections.result.querySelector('[data-act="continue"]')?.addEventListener('click', () => this.onContinue());
    this.sections.result.querySelector('[data-act="replay"]')?.addEventListener('click', () => this.onReplay());
    this.sections.result.querySelector('[data-act="clip"]')?.addEventListener('click', () => this.onClip());
    this.sections.result.querySelector('[data-act="skip"]')?.addEventListener('click', () => this.onSkip());
    this.sections.clip.innerHTML = `
      <div class="clip-bar"><span data-ref="c-text"></span><button type="button" data-act="clip-stop"></button></div>`;
    this.sections.clip.querySelector('[data-act="clip-stop"]')?.addEventListener('click', () => this.onClipStop());
    this.sections.summary.innerHTML = `
      <div class="summary-card">
        <h2>세션 요약</h2>
        <p class="total" data-ref="s-total"></p>
        <table class="summary-table"><thead><tr><th>목표</th><th>별</th><th>단계</th><th>작동</th><th>수리</th><th>첫 배치</th><th>몸 굳히기</th><th>개입</th></tr></thead><tbody data-ref="s-rows"></tbody></table>
        <p class="hint">플레이테스트 메모: "한 판 더"가 나왔나요? 작동 순간 반응은 어땠나요?</p>
        <button type="button" data-act="restart"></button>
      </div>`;
    this.sections.summary.querySelector('[data-act="restart"]')?.addEventListener('click', () => this.onContinue());
  }

  private ref(section: Exclude<ScreenName, 'none'>, name: string): HTMLElement {
    return el(this.sections[section], `[data-ref="${name}"]`);
  }

  private setHtml(target: HTMLElement, key: string, html: string): void {
    if (this.cache.get(key) === html) return;
    this.cache.set(key, html);
    target.innerHTML = html;
  }

  private setWall(target: HTMLElement, key: string, text: string): void {
    if (this.cache.get(key) !== text) this.walls = null;
    this.setText(target, key, text);
  }

  private setText(target: HTMLElement, key: string, text: string): void {
    if (this.cache.get(key) === text) return;
    this.cache.set(key, text);
    target.textContent = text;
  }

  dispose(): void {
    window.removeEventListener('resize', this.forgetSizes);
  }

  private readonly forgetSizes = () => {
    this.view = null;
    this.walls = null;
    this.tagSizes.length = 0;
  };

  show(name: ScreenName): void {
    for (const [key, section] of Object.entries(this.sections)) section.hidden = key !== name;
    this.walls = null;
  }

  setDevices(devices: DeviceId[]): void {
    this.devices = devices;
  }

  private keys(action: KeyAction): string {
    return esc(keyNames(this.devices, action).join(' · '));
  }

  private caps(action: KeyAction): string {
    return keyCaps(keyNames(this.devices, action));
  }

  setLoading(text: string | null): void {
    this.loading.hidden = text === null;
    if (text !== null) this.loading.textContent = text;
  }

  title(slots: (string | null)[]): void {
    const every = (action: KeyAction) => keyCaps(keyNames(DEVICE_ORDER, action));
    const next = slots.indexOf(null);
    const seat = (device: string | null, i: number) => {
      if (device) return `<li class="slot p${i + 1} joined"><b>P${i + 1}</b> ${esc(device)}</li>`;
      return i === next ? `<li class="slot next">${keyCaps(JOIN_KEYS)} 참가</li>` : '<li class="slot">빈자리</li>';
    };
    this.setHtml(this.ref('title', 't-slots'), 't-slots', slots.map(seat).join(''));
    const full = next < 0 ? '<b>자리가 다 찼어요</b>' : '';
    this.setHtml(this.ref('title', 't-hint'), 't-hint', `${full}<span>나가기${every('cycle')}</span><span>시작${every('run')}</span>`);
  }

  goal(goal: GoalDef, index: number, total: number, secondsLeft: number, left: (kind: PartKind) => number): void {
    this.setText(this.ref('goal', 'goal-step'), 'g-step', `목표 ${index + 1} / ${total}`);
    this.setText(this.ref('goal', 'goal-title'), 'g-title', goal.title);
    this.setText(this.ref('goal', 'goal-desc'), 'g-desc', goal.description);
    this.setText(this.ref('goal', 'goal-hint'), 'g-hint', goal.hint);
    this.setHtml(
      this.ref('goal', 'goal-stars'),
      'g-stars',
      starConditions(goal).map((t, i) => `<li><span class="star-icons">${'★'.repeat(i + 1)}</span>${esc(t)}</li>`).join(''),
    );
    this.setHtml(this.ref('goal', 'goal-budget'), 'g-budget', budgetChips(goal, left));
    this.setHtml(this.ref('goal', 'goal-footer'), 'g-footer', `<span>${this.keys('run')}: 바로 시작 (${Math.ceil(secondsLeft)}초 뒤 자동)</span>${index === 0 ? `<span>${this.keys('cycle')}: 참가 화면으로</span>` : ''}`);
  }

  build(goal: GoalDef, label: string, secondsLeft: number, gauge: number, left: (kind: PartKind) => number, players: PlayerPanel[]): void {
    this.setText(this.ref('build', 'b-title'), 'b-title', goal.title);
    this.setHtml(this.ref('build', 'b-stars'), 'b-stars', starConditions(goal).map((t, i) => `<li><span class="star-icons">${'★'.repeat(i + 1)}</span>${esc(t)}</li>`).join(''));
    this.setText(this.ref('build', 'b-label'), 'b-label', label);
    this.setWall(this.ref('build', 'b-time'), 'b-time', `${Math.max(0, Math.ceil(secondsLeft))}`);
    this.setText(this.ref('build', 'b-keys'), 'b-keys', `${keyNames(this.devices, 'run').join(' · ')} 길게: 작동!`);
    this.ref('build', 'b-gauge').style.width = `${Math.round(Math.min(1, gauge) * 100)}%`;
    this.setHtml(this.ref('build', 'b-tray'), 'b-tray', budgetChips(goal, left));
    const cards = players.map((p, i) => {
      const part = p.kind ? `${PARTS[p.kind].icon} ${esc(PARTS[p.kind].label)} <em>×${p.left}</em>` : '남은 부품 없음';
      const state = p.pose
        ? `<span class="frozen">${POSES[p.pose].icon} ${esc(POSES[p.pose].label)}으로 굳음</span>`
        : p.state === 'reject'
          ? `<span class="bad">${esc(p.reason ?? '놓을 수 없음')}</span>`
          : p.state === 'pick'
            ? '<span class="pick">집기 가능</span>'
            : '<span class="ok">놓기 가능</span>';
      const meta = p.lost ? '<span class="bad">연결 끊김 · 다시 연결하고 A</span>' : `회전 ${p.rot * 15}° · ${state}`;
      return `<div class="player-card p${i + 1}"><b>P${i + 1} · ${esc(p.device)}</b><div class="part">${part}</div><div class="meta">${meta}</div></div>`;
    });
    const side = (odd: number) => `<div class="side">${cards.filter((_, i) => i % 2 === odd).join('')}</div>`;
    this.setHtml(this.ref('build', 'b-players'), 'b-players', side(0) + side(1));
  }

  action(view: ActionView): void {
    this.setText(this.ref('action', 'a-stages'), 'a-stages', String(view.stages));
    this.ref('action', 'a-banner').classList.toggle('visible', view.banner);
    this.setHtml(this.ref('action', 'a-chain'), 'a-chain', chainChips(view.chain, view.nudges));
    this.setHtml(this.ref('action', 'a-helpers'), 'a-helpers', view.helpers.map((h, i) => this.helper(h, i)).join(''));
    const last = view.lastChance;
    const box = this.ref('action', 'a-last');
    if (box.hidden === Boolean(last)) this.walls = null;
    box.hidden = !last;
    if (!last) return;
    this.setText(this.ref('action', 'a-seconds'), 'a-seconds', String(last.seconds));
    this.setHtml(this.ref('action', 'a-stop'), 'a-stop', `그만하기 ${keyCaps(last.stop)} 길게`);
    this.ref('action', 'a-gauge').style.width = `${Math.round(Math.min(1, last.gauge) * 100)}%`;
  }

  private helper(view: HelperView, player: number): string {
    const open = view.state === 'near' || view.state === 'far';
    const body = open ? view.keys.map(([kind, names]) => `<span>${keyCaps(names)} ${NUDGES[kind].label}</span>`).join('') : `<span>${HELPER_NOTES[view.state as keyof typeof HELPER_NOTES]}</span>`;
    return `<li class="helper p${player + 1} ${view.state}"><b>P${player + 1}</b>${body}</li>`;
  }

  skipGauge(gauge: number): void {
    el(this.sections.result, '[data-act="skip"]').style.setProperty('--fill', `${Math.round(gauge * 100)}%`);
  }

  result(view: ResultView): void {
    this.setText(this.ref('result', 'r-head'), 'r-head', view.success ? '성공!' : '실패…');
    this.sections.result.classList.toggle('fail', !view.success);
    this.setText(this.ref('result', 'r-reason'), 'r-reason', reasonLine(view.success, view.reason));
    const conds = starConditions(view.goal);
    this.setHtml(
      this.ref('result', 'r-stars'),
      'r-stars',
      view.starFlags.map((on, i) => `<span class="${on ? 'on' : 'off'}" title="${esc(conds[i])}">★</span>`).join('') + `<small>${view.stars}개</small>`,
    );
    this.ref('result', 'r-penalty').hidden = !view.penalty;
    this.setText(this.ref('result', 'r-stages'), 'r-stages', `연쇄 ${view.stages}단계`);
    this.setHtml(this.ref('result', 'r-chain'), 'r-chain', chainChips(view.chain, view.nudges, view.breakKey));
    this.setText(this.ref('result', 'r-help'), 'r-help', helpLine(view.help, view.nudges));
    this.setText(this.ref('result', 'r-break'), 'r-break', view.success || !view.breakLabel ? '' : `끊긴 지점: ${view.breakLabel}`);
    const cont = el<HTMLButtonElement>(this.sections.result, '[data-act="continue"]');
    this.setHtml(cont, 'r-cont', `${view.success ? (view.last ? '요약 보기' : '다음 목표') : '수리하기'} ${this.caps('run')}`);
    this.setHtml(el(this.sections.result, '[data-act="replay"]'), 'r-replay', `리플레이 ${this.caps('place')}`);
    const clip = el<HTMLButtonElement>(this.sections.result, '[data-act="clip"]');
    this.setHtml(clip, 'r-clip-key', `클립 저장 ${this.caps('freeze')}`);
    clip.hidden = !view.canClip;
    this.setText(this.ref('result', 'r-clip'), 'r-clip', view.canClip ? view.clipNote : '이 브라우저에서는 클립을 저장할 수 없어요');
    const skip = el<HTMLButtonElement>(this.sections.result, '[data-act="skip"]');
    this.setHtml(skip, 'r-skip', `건너뛰기 ${this.caps('cycle')} 길게`);
    skip.hidden = view.success;
  }

  clip(seconds: number, packing: boolean): void {
    this.setText(this.ref('clip', 'c-text'), 'c-text', packing ? '파일 만드는 중…' : `클립 저장 중 ${Math.ceil(seconds)}초`);
    const stop = el<HTMLButtonElement>(this.sections.clip, '[data-act="clip-stop"]');
    this.setHtml(stop, 'c-stop', `그만두기 ${this.caps('run')}`);
    stop.hidden = packing;
  }

  summary(records: GoalRecord[], total: number): void {
    this.setText(this.ref('summary', 's-total'), 's-total', `총 별 ${total} / ${records.length * 3}`);
    this.setHtml(el(this.sections.summary, '[data-act="restart"]'), 's-restart', `처음으로 ${this.caps('run')}`);
    this.setHtml(
      this.ref('summary', 's-rows'),
      's-rows',
      records
        .map(
          (r) =>
            `<tr><td>${esc(r.title)}</td><td class="stars-cell">${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}</td><td>${r.stages}</td><td>${r.runs}</td><td>${r.repairs}</td><td>${r.firstPlaceSeconds === null ? '-' : `${r.firstPlaceSeconds.toFixed(1)}초`}</td><td>${r.freezes}</td><td>${helpCount(r)}</td></tr>`,
        )
        .join(''),
    );
  }

  setGrandpa(pos: { x: number; y: number } | null, awake: boolean): void {
    this.grandpaLabel.hidden = !pos;
    if (!pos) return;
    this.grandpaLabel.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
    this.setText(this.grandpaLabel, 'grandpa', awake ? '!' : 'Zzz');
    this.grandpaLabel.classList.toggle('awake', awake);
  }

  setHeadTags(tags: (HeadTag | null)[]): void {
    this.view ??= { width: this.labels.clientWidth, height: this.labels.clientHeight };
    const { view } = this;
    const wanted = this.headTags.map((node, i) => {
      const tag = tags[i];
      node.hidden = !tag || !inView(tag, view);
      if (!tag || node.hidden) return null;
      const html = `${esc(tag.name)}${tag.hint ? guideHtml(tag.hint) : ''}`;
      if (this.cache.get(`tag-${i}`) !== html) delete this.tagSizes[i];
      this.setHtml(node, `tag-${i}`, html);
      node.classList.toggle('name-tag', tag.name !== '');
      this.tagSizes[i] ??= { width: node.offsetWidth, height: node.offsetHeight };
      const { width, height } = this.tagSizes[i];
      return { x: tag.x - width / 2, y: tag.y - height, width, height };
    });
    this.walls ??= this.measureWalls();
    this.tagBoxes = this.tagStack.place(wanted, view, this.walls);
    this.tagBoxes.forEach((box, i) => {
      if (box) this.headTags[i].style.transform = `translate(${box.x}px, ${box.y}px)`;
    });
    this.poseNames.forEach((_, i) => this.liftPoseName(i));
  }

  private measureWalls(): Box[] {
    const origin = this.labels.getBoundingClientRect();
    return [el(this.sections.build, '.timer-box'), this.ref('action', 'a-last')]
      .map((node) => node.getBoundingClientRect())
      .filter((r) => r.width > 0)
      .map(({ x, y, width, height }) => ({ x: x - origin.x, y: y - origin.y, width, height }));
  }

  setBreak(pos: { x: number; y: number } | null): void {
    this.breakLabel.hidden = !pos;
    if (pos) this.breakLabel.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  }

  popup(pos: { x: number; y: number }, text: string): HTMLElement {
    const p = document.createElement('div');
    p.className = 'float-label popup';
    p.textContent = text;
    p.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
    this.labels.append(p);
    window.setTimeout(() => p.remove(), 1100);
    return p;
  }

  poseName(player: number, head: { x: number; y: number } | null, label: string): void {
    this.poseNames[player]?.node.remove();
    if (!head) return;
    const node = this.popup(head, label);
    node.classList.add('pose', `p${player + 1}`);
    this.poseNames[player] = { node, head };
    this.liftPoseName(player);
  }

  private liftPoseName(player: number): void {
    const { node, head } = this.poseNames[player];
    const y = Math.min(head.y, this.tagBoxes[player]?.y ?? head.y) - TAG_GAP;
    node.style.transform = `translate(${head.x}px, ${y}px)`;
  }

  clearPopups(): void {
    this.labels.querySelectorAll('.popup').forEach((p) => p.remove());
  }
}
