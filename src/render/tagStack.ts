// 글자 판의 자리 (머리 위에 놓고, 겹치면 위로 쌓고, 화면 안에 두기)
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
export const TAG_SLACK = 6;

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

export function stackTags(wanted: (Box | null)[], view: Size, walls: Box[] = [], pushed: boolean[] = []): (Box | null)[] {
  const taken = [...walls];
  return wanted.map((want, i) => {
    if (!want) return null;
    const slack = pushed[i] ? TAG_SLACK : 0;
    let box = clampBox(want, view);
    let up = true;
    for (let tries = taken.length * 2; tries > 0; tries--) {
      const hit = taken.find((t) => overlaps(t, box, slack));
      if (!hit) break;
      const above = hit.y - TAG_GAP - box.height;
      up &&= above >= TAG_EDGE;
      box = clampBox({ ...box, y: up ? above : hit.y + hit.height + TAG_GAP }, view);
    }
    taken.push(box);
    return box;
  });
}
