// 한국어 DOM 화면 (시작·참가 자리·목표 카드·빌드 HUD·작동 HUD·결과·세션 요약·이름표와 라벨)
import { DEVICES, DEVICE_ORDER, keyNames, type DeviceId, type KeyAction } from '../input/devices';
import type { GoalDef } from '../sim/data/goals';
import { PARTS, POSES, type PartKind, type PoseKind } from '../sim/data/parts';
import type { ChainStep, JudgeReason } from '../sim/run';
import { MAX_PLAYERS } from '../game/party';
import type { GoalRecord } from '../game/session';

export type ScreenName = 'title' | 'goal' | 'build' | 'action' | 'result' | 'summary' | 'none';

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

export interface NameTag {
  x: number;
  y: number;
  lost: boolean;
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
  goal: GoalDef;
  last: boolean;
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
  ['rotate', '회전'],
  ['cycle', '부품 바꾸기'],
  ['freeze', '몸 굳히기'],
  ['run', '작동 (길게)'],
];
const CONTROL_COLUMNS: [DeviceId, string][] = [
  ['kb-left', DEVICES['kb-left'].label],
  ['kb-right', DEVICES['kb-right'].label],
  ['pad0', '패드'],
];

const JOIN_KEYS = CONTROL_COLUMNS.map(([d]) => (DEVICES[d].pad === null ? DEVICES[d].names.place : `패드 ${DEVICES[d].names.place}`));

function keyCaps(names: string[]): string {
  return names.map((n) => `<kbd>${esc(n)}</kbd>`).join('');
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

export class Screens {
  private readonly sections: Record<Exclude<ScreenName, 'none'>, HTMLElement>;
  private readonly labels: HTMLElement;
  private readonly grandpaLabel: HTMLElement;
  private readonly breakLabel: HTMLElement;
  private readonly nameTags: HTMLElement[] = [];
  private readonly loading: HTMLElement;
  private cache = new Map<string, string>();
  private devices: DeviceId[] = [];
  onQuickStart: (players: 1 | 2) => void = () => {};
  onContinue: () => void = () => {};
  onReplay: () => void = () => {};
  onSkip: () => void = () => {};

  constructor(root: HTMLElement) {
    this.sections = {
      title: el(root, '#screen-title'),
      goal: el(root, '#screen-goal'),
      build: el(root, '#hud-build'),
      action: el(root, '#hud-action'),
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
      tag.className = `name-tag p${i}`;
      tag.hidden = true;
      this.nameTags.push(tag);
    }
    this.labels.append(this.grandpaLabel, this.breakLabel, ...this.nameTags);
    this.buildSkeletons();
  }

  private buildSkeletons(): void {
    this.sections.title.innerHTML = `
      <div class="title-card">
        <p class="eyebrow">몸까지 부품으로 쓰는 연쇄 장치 파티</p>
        <h1>인간 장치</h1>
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
      <div class="chain" data-ref="a-chain"></div>`;
    this.sections.result.innerHTML = `
      <div class="result-card">
        <h2 data-ref="r-head"></h2>
        <p class="reason" data-ref="r-reason"></p>
        <div class="big-stars" data-ref="r-stars"></div>
        <p class="penalty" data-ref="r-penalty">수리 후 성공: 별 −1</p>
        <p class="stage-line" data-ref="r-stages"></p>
        <div class="chain" data-ref="r-chain"></div>
        <p class="break-line" data-ref="r-break"></p>
        <div class="buttons">
          <button type="button" data-act="continue"></button>
          <button type="button" data-act="replay"></button>
          <button type="button" data-act="skip"></button>
        </div>
      </div>`;
    this.sections.result.querySelector('[data-act="continue"]')?.addEventListener('click', () => this.onContinue());
    this.sections.result.querySelector('[data-act="replay"]')?.addEventListener('click', () => this.onReplay());
    this.sections.result.querySelector('[data-act="skip"]')?.addEventListener('click', () => this.onSkip());
    this.sections.summary.innerHTML = `
      <div class="summary-card">
        <h2>세션 요약</h2>
        <p class="total" data-ref="s-total"></p>
        <table class="summary-table"><thead><tr><th>목표</th><th>별</th><th>단계</th><th>작동</th><th>수리</th><th>첫 배치</th><th>몸 굳히기</th></tr></thead><tbody data-ref="s-rows"></tbody></table>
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

  private setText(target: HTMLElement, key: string, text: string): void {
    if (this.cache.get(key) === text) return;
    this.cache.set(key, text);
    target.textContent = text;
  }

  show(name: ScreenName): void {
    for (const [key, section] of Object.entries(this.sections)) section.hidden = key !== name;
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
    this.setText(this.ref('build', 'b-time'), 'b-time', `${Math.max(0, Math.ceil(secondsLeft))}`);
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

  action(stages: number, chain: ChainStep[], bannerVisible: boolean): void {
    this.setText(this.ref('action', 'a-stages'), 'a-stages', String(stages));
    this.ref('action', 'a-banner').classList.toggle('visible', bannerVisible);
    this.setHtml(this.ref('action', 'a-chain'), 'a-chain', chain.map((c) => `<span class="chip">${c.icon} ${esc(c.label)}</span>`).join('<i>›</i>'));
  }

  result(view: ResultView): void {
    this.setText(this.ref('result', 'r-head'), 'r-head', view.success ? '성공!' : '실패…');
    this.sections.result.classList.toggle('fail', !view.success);
    this.setText(this.ref('result', 'r-reason'), 'r-reason', view.success && view.reason ? REASON_TEXT[view.reason] : '연쇄가 목표까지 닿지 못했어요');
    const conds = starConditions(view.goal);
    this.setHtml(
      this.ref('result', 'r-stars'),
      'r-stars',
      view.starFlags.map((on, i) => `<span class="${on ? 'on' : 'off'}" title="${esc(conds[i])}">★</span>`).join('') + `<small>${view.stars}개</small>`,
    );
    this.ref('result', 'r-penalty').hidden = !view.penalty;
    this.setText(this.ref('result', 'r-stages'), 'r-stages', `연쇄 ${view.stages}단계`);
    this.setHtml(
      this.ref('result', 'r-chain'),
      'r-chain',
      view.chain.map((c) => `<span class="chip${c.key === view.breakKey ? ' broken' : ''}">${c.icon} ${esc(c.label)}</span>`).join('<i>›</i>'),
    );
    this.setText(this.ref('result', 'r-break'), 'r-break', view.success || !view.breakLabel ? '' : `끊긴 지점: ${view.breakLabel}`);
    const cont = el<HTMLButtonElement>(this.sections.result, '[data-act="continue"]');
    this.setHtml(cont, 'r-cont', `${view.success ? (view.last ? '요약 보기' : '다음 목표') : '수리하기'} ${this.caps('run')}`);
    this.setHtml(el(this.sections.result, '[data-act="replay"]'), 'r-replay', `리플레이 ${this.caps('place')}`);
    const skip = el<HTMLButtonElement>(this.sections.result, '[data-act="skip"]');
    this.setHtml(skip, 'r-skip', `건너뛰기 ${this.caps('cycle')}`);
    skip.hidden = view.success;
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
            `<tr><td>${esc(r.title)}</td><td class="stars-cell">${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}</td><td>${r.stages}</td><td>${r.runs}</td><td>${r.repairs}</td><td>${r.firstPlaceSeconds === null ? '-' : `${r.firstPlaceSeconds.toFixed(1)}초`}</td><td>${r.freezes}</td></tr>`,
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

  setNameTags(tags: (NameTag | null)[]): void {
    this.nameTags.forEach((node, i) => {
      const tag = tags[i];
      node.hidden = !tag;
      if (!tag) return;
      this.setText(node, `tag-${i}`, `P${i + 1}${tag.lost ? ' 연결 끊김' : ''}`);
      node.style.transform = `translate(${tag.x}px, ${tag.y}px) translate(-50%, -100%)`;
    });
  }

  setBreak(pos: { x: number; y: number } | null): void {
    this.breakLabel.hidden = !pos;
    if (pos) this.breakLabel.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  }

  popup(pos: { x: number; y: number }, text: string): void {
    const p = document.createElement('div');
    p.className = 'float-label popup';
    p.textContent = text;
    p.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
    this.labels.append(p);
    window.setTimeout(() => p.remove(), 1100);
  }

  clearPopups(): void {
    this.labels.querySelectorAll('.popup').forEach((p) => p.remove());
  }
}
