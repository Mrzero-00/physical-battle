// 글자 판의 자리 (머리 위에 놓고, 겹치면 뒤에 선 사람 것을 위로 쌓고, 위가 막히면 옆에 두기)
export interface Size {
  width: number;
  height: number;
}

export interface Box extends Size {
  x: number;
  y: number;
}

export const TAG_GAP = 8;
export const TAG_EDGE = 8;
const NEAR = 1.5;
const DROP = 1 / 30;

export function inView(p: { x: number; y: number }, view: Size): boolean {
  return p.x >= 0 && p.x <= view.width && p.y >= 0 && p.y <= view.height;
}

export function overlaps(a: Box, b: Box, slack = 0): boolean {
  return a.x < b.x + b.width + slack && b.x < a.x + a.width + slack && a.y < b.y + b.height + slack && b.y < a.y + a.height + slack;
}

export function clampBox(box: Box, view: Size): Box {
  const x = Math.max(TAG_EDGE, Math.min(view.width - TAG_EDGE - box.width, box.x));
  const y = Math.max(TAG_EDGE, Math.min(view.height - TAG_EDGE - box.height, box.y));
  return { ...box, x, y };
}

function nearness(a: Box, b: Box, reach: number): number {
  const apart = Math.max(a.x - b.x - b.width, b.x - a.x - a.width);
  return Math.max(0, Math.min(1, 1 - apart / reach));
}

interface Spot {
  side: number;
  box: Box;
}

export class TagStack {
  private order: number[] = [];
  private sides: number[] = [];

  place(wanted: (Box | null)[], view: Size, walls: Box[] = []): (Box | null)[] {
    const front = (i: number) => (wanted[i] ? wanted[i].y - this.order.indexOf(i) * wanted[i].height * NEAR : 0);
    wanted.forEach(() => (this.order = wanted.map((_, i) => i).sort((a, b) => front(b) - front(a))));
    const placed: (Box | null)[] = wanted.map(() => null);
    for (const i of this.order) {
      const want = wanted[i];
      const spot = want && this.spot(clampBox(want, view), view, walls, placed, this.sides[i] ?? 0);
      this.sides[i] = spot?.side ?? 0;
      placed[i] = spot?.box ?? null;
    }
    return placed;
  }

  private spot(want: Box, view: Size, walls: Box[], placed: (Box | null)[], was: number): Spot {
    const tags = placed.filter((t) => t !== null);
    const near = want.height * NEAR;
    const at = (x: number, reach: number): Box => {
      const box = { ...want, x };
      return { ...box, y: want.y - Math.max(0, ...tags.map((t) => nearness(box, t, reach) * (want.y + want.height + TAG_GAP - t.y))) };
    };
    const fits = (box: Box, room = 0) => {
      const { x, y } = clampBox(box, view);
      return x === box.x && y === box.y && !walls.some((w) => overlaps(w, box, TAG_GAP + room - 0.01)) && !tags.some((t) => overlaps(t, box));
    };
    const above = at(want.x, near);
    if (fits(above, was ? near : 0)) return { side: 0, box: above };
    const under = walls.map((w) => ({ side: 0, box: { ...want, y: w.y + w.height + TAG_GAP } })).filter(({ box }) => box.y > want.y && box.y <= want.y + view.height * DROP);
    const beside = [...walls, ...placed].flatMap((b, k) => {
      const reach = k < walls.length ? near : TAG_GAP;
      return b ? [{ side: k * 2 + 1, box: at(b.x - TAG_GAP - want.width, reach) }, { side: k * 2 + 2, box: at(b.x + b.width + TAG_GAP, reach) }] : [];
    });
    const far = ({ side, box }: Spot) =>
      Math.abs(box.x - want.x) + Math.abs(box.y - want.y) + (side > walls.length * 2 ? view.width : 0) - (side && side === was ? want.width : 0);
    const [best] = [...under, ...beside].filter(({ box }) => fits(box)).sort((a, b) => far(a) - far(b));
    return best ?? { side: 0, box: clampBox(above, view) };
  }
}
