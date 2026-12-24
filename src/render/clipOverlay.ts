// 클립 화면 구성 (글자 판의 자리 계산과 그리기, 카메라 맞춤)
import { GAME_NAME } from '../brand';
import { CLIP_COLORS, PLAYER_COLORS } from './palette';
import { TAG_GAP, TagStack, clampBox, inView, overlaps, type Box } from './tagStack';

export const CLIP_SIZE = { width: 1280, height: 720 };
export const CLIP_CARD = { x: 656, y: 60, width: 596, height: 600 };

const FREE = { x: 60, y: 130 };
const ZOOM = { min: 1, max: 1.9 };
const FONT = "'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', system-ui, sans-serif";
const EDGE = 28;
const PLATE_TALL = 1.3;
const CALL_SIZE = 64;
const CALLS_IN_ROW = 2;
const CALL_ROW = CALL_SIZE * PLATE_TALL + TAG_GAP;
const CARD_PAD = 34;
const LINE = 1.2;
const BASELINE = 0.36;
const BORDER = 5;
const HEAD_WIDE = 84;
const AWAY_SECONDS = 1;
const JUMP = 15;
const RADIUS = 28;

export type Measure = (text: string, size: number) => number;

interface Point {
  x: number;
  y: number;
}

export interface Label extends Point {
  covered: number;
}

interface Run {
  text: string;
  size: number;
  color: string;
}

export interface Plate {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  border: string | null;
  runs: (Run & { x: number; y: number; width: number })[];
}

export interface ClipView {
  goal: string;
  stages: number;
  fast: boolean;
  heads: (Point | null)[];
  solo?: boolean;
  calls: { player: number; label: string }[];
  grandpa: (Point & { awake: boolean }) | null;
  stuck: Point | null;
  card: { success: boolean; stars: number; reason: string; help: string } | null;
}

function rowOf(runs: Run[], measure: Measure, y: number): Plate['runs'] {
  const gap = Math.max(...runs.map((r) => r.size)) * 0.14;
  let x = 0;
  return runs.map((r) => {
    const width = measure(r.text, r.size);
    const placed = { ...r, x, y, width };
    x += width + gap;
    return placed;
  });
}

function shift(runs: Plate['runs'], dx: number, dy: number): Plate['runs'] {
  return runs.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy }));
}

function plateOf(runs: Run[], measure: Measure, fill: string = CLIP_COLORS.plate, border: string | null = null): Plate {
  const size = Math.max(...runs.map((r) => r.size));
  const side = size * 0.42;
  const height = size * PLATE_TALL;
  const row = rowOf(runs, measure, height / 2 + size * BASELINE);
  const last = row[row.length - 1];
  return { x: 0, y: 0, width: last.x + last.width + side * 2, height, fill, border, runs: shift(row, side, 0) };
}

function put(plate: Plate, x: number, y: number, right = CLIP_SIZE.width): Plate {
  const box = clampBox({ x, y, width: plate.width, height: plate.height }, { width: right, height: CLIP_SIZE.height });
  return { ...plate, ...box, runs: shift(plate.runs, box.x - plate.x, box.y - plate.y) };
}

function nameTags(heads: ClipView['heads'], measure: Measure, fixed: Plate[]): { plate: Plate; head: Point }[] {
  const plates = heads.map((head, player) => {
    if (!head || !inView(head, CLIP_SIZE)) return null;
    const plate = plateOf([{ text: `P${player + 1}`, size: 36, color: CLIP_COLORS.ink }], measure, CLIP_COLORS.plate, PLAYER_COLORS[player]);
    return put(plate, head.x - plate.width / 2, head.y - plate.height - TAG_GAP);
  });
  const boxes = new TagStack().place(plates, CLIP_SIZE);
  return plates.flatMap((plate, i) => {
    const [box, head] = [boxes[i], heads[i]];
    if (!plate || !box || !head) return [];
    const covered = fixed.some((p) => overlaps(p, box));
    const spot = covered && !boxes.some((p, k) => p && k !== i && overlaps(p, plate)) ? plate : box;
    boxes[i] = spot;
    return [{ plate: put(plate, spot.x, spot.y), head }];
  });
}

function wrap(text: string, size: number, width: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const joined = lines.length > 0 ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length > 0 && measure(joined, size) <= width) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return text ? lines : [];
}

function cardPlate({ stages }: ClipView, card: NonNullable<ClipView['card']>, measure: Measure): Plate {
  const { ink, muted, ok, danger, gold, noStar, help } = CLIP_COLORS;
  const lines = (text: string, size: number, color: string) => wrap(text, size, CLIP_CARD.width - CARD_PAD * 2, measure).map((line) => [{ text: line, size, color }]);
  const blocks: Run[][][] = [
    [[{ text: card.success ? '성공!' : '실패…', size: 104, color: card.success ? ok : danger }]],
    [[1, 2, 3].map((n) => ({ text: '★', size: 88, color: n <= card.stars ? gold : noStar }))],
    lines(card.reason, 44, ink),
    lines(card.help, 48, help),
    lines(`연쇄 ${stages}단계`, 44, muted),
    lines(GAME_NAME, 56, ink),
  ].filter((block) => block.length > 0);
  const tall = blocks.flat().reduce((sum, row) => sum + row[0].size * LINE, 0);
  const gap = (CLIP_CARD.height - tall) / (blocks.length + 1);
  let y = CLIP_CARD.y;
  const runs = blocks.flatMap((block) => {
    y += gap;
    return block.flatMap((row) => {
      const { size } = row[0];
      y += size * LINE;
      return shift(rowOf(row, measure, y - (size * LINE) / 2 + size * BASELINE), CLIP_CARD.x + CARD_PAD, 0);
    });
  });
  return { ...CLIP_CARD, fill: CLIP_COLORS.plate, border: null, runs };
}

function callPlates({ calls, fast }: ClipView, measure: Measure): Plate[] {
  const plate = (text: string, border: string | null) => plateOf([{ text, size: CALL_SIZE, color: CLIP_COLORS.ink }], measure, CLIP_COLORS.plate, border);
  const rows: Plate[][] = [];
  [...calls]
    .sort((a, b) => a.player - b.player)
    .forEach(({ player, label }, i) => {
      if (i % CALLS_IN_ROW === 0) rows.push([]);
      rows[rows.length - 1].push(plate(`P${player + 1} ${label}!`, PLAYER_COLORS[player]));
    });
  if (fast) rows.push([plate('빨리 감기 »', null)]);
  return rows.flatMap((row, i) => {
    let x = (CLIP_SIZE.width - row.reduce((sum, p) => sum + p.width, TAG_GAP * (row.length - 1))) / 2;
    return row.map((p) => {
      const placed = put(p, x, CLIP_SIZE.height - EDGE + TAG_GAP - CALL_ROW * (rows.length - i));
      x += p.width + TAG_GAP;
      return placed;
    });
  });
}

export function layoutClip(view: ClipView, measure: Measure, seconds = 0, labels = new Map<string, Label>()): Plate[] {
  const { plate: white, ink, muted, danger, sleep } = CLIP_COLORS;
  if (view.card) {
    const card = cardPlate(view, view.card, measure);
    if (!view.stuck) return [card];
    const mark = plateOf([{ text: '여기서 끊겼어요', size: 44, color: white }], measure, danger);
    return [put(mark, view.stuck.x - mark.width / 2, view.stuck.y - mark.height / 2, CLIP_CARD.x), card];
  }
  const goal = plateOf([{ text: `목표: ${view.goal}`, size: 48, color: ink }], measure);
  const count = plateOf([{ text: '연쇄', size: 44, color: muted }, { text: String(view.stages), size: 72, color: ink }, { text: '단계', size: 44, color: muted }], measure);
  const name = plateOf([{ text: GAME_NAME, size: 44, color: ink }], measure);
  const plates = [
    put(goal, EDGE, EDGE),
    put(count, CLIP_SIZE.width - EDGE - count.width, EDGE),
    put(name, EDGE, CLIP_SIZE.height - EDGE - name.height),
    ...callPlates(view, measure),
  ];
  const clear = (plate: Plate, others: Box[], from: Point = plate) => {
    const { text } = plate.runs[0];
    const [x, y] = [plate.x - from.x, plate.y - from.y];
    const was = labels.get(text) ?? { x, y, covered: -Infinity };
    const slack = seconds - was.covered >= AWAY_SECONDS ? 0 : plate.height;
    const hide = Math.hypot(x - was.x, y - was.y) > JUMP || others.some((p) => overlaps(p, plate, slack));
    const covered = hide ? seconds : was.covered;
    labels.set(text, { x, y, covered });
    return seconds - covered >= AWAY_SECONDS;
  };
  view.heads.forEach((head, i) => {
    if (!head || !inView(head, CLIP_SIZE)) labels.delete(`P${i + 1}`);
  });
  const tags = view.solo ? [] : nameTags(view.heads, measure, plates).flatMap(({ plate, head }) => (clear(plate, plates, head) ? [plate] : []));
  if (view.grandpa && inView(view.grandpa, CLIP_SIZE)) {
    const { x, y, awake } = view.grandpa;
    const plate = awake ? plateOf([{ text: '!', size: 44, color: white }], measure, danger) : plateOf([{ text: 'Zzz', size: 44, color: sleep }], measure);
    const sound = put(plate, x - plate.width / 2, y - plate.height / 2);
    const heads = view.heads.flatMap((h) => (h ? [{ x: h.x - HEAD_WIDE / 2, y: h.y, width: HEAD_WIDE, height: HEAD_WIDE }] : []));
    if (clear(sound, [...tags, ...plates, ...heads])) plates.unshift(sound);
  }
  return [...tags, ...plates];
}

export function fitClip(points: Point[], pixels: number, calls: number): Point & { zoom: number } {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [left, right, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const below = Math.max(FREE.y, EDGE + CALL_ROW * Math.ceil(calls / CALLS_IN_ROW));
  const fit = Math.min((CLIP_SIZE.width - FREE.x * 2) / (right - left), (CLIP_SIZE.height - FREE.y - below) / (high - low)) / pixels;
  const zoom = Math.max(ZOOM.min, Math.min(ZOOM.max, fit));
  return { x: (left + right) / 2, y: (low + high) / 2 - (below - FREE.y) / 2 / (pixels * zoom), zoom };
}

function fontOf(size: number): string {
  return `900 ${size}px ${FONT}`;
}

export function measureWith(ctx: CanvasRenderingContext2D): Measure {
  return (text, size) => {
    ctx.font = fontOf(size);
    return ctx.measureText(text).width;
  };
}

export function drawPlates(ctx: CanvasRenderingContext2D, plates: Plate[]): void {
  for (const { x, y, width, height, fill, border, runs } of plates) {
    const box = (dy: number, color: string) => {
      ctx.beginPath();
      ctx.roundRect(x, y + dy, width, height, Math.min(RADIUS, height / 2));
      ctx.fillStyle = color;
      ctx.fill();
    };
    box(6, CLIP_COLORS.lift);
    box(0, fill);
    if (border) {
      ctx.lineWidth = BORDER;
      ctx.strokeStyle = border;
      ctx.stroke();
    }
    for (const r of runs) {
      ctx.font = fontOf(r.size);
      ctx.fillStyle = r.color;
      ctx.fillText(r.text, r.x, r.y);
    }
  }
}
