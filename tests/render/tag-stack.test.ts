// GD-8 글자 판 쌓기 테스트 (붙어 선 네 사람, 시간 상자와 배너, 큰 창과 낮은 창, 화면 밖, 떨림)
import { describe, expect, test } from 'vitest';
import { TAG_EDGE, TAG_GAP, TAG_SLACK, inView, overlaps, stackTags, type Box, type Size } from '../../src/render/tagStack';

type Spot = [number, number];

const HD: Size = { width: 1280, height: 720 };
const TV: Size = { width: 1920, height: 1080 };
const TAG: Size = { width: 190, height: 32 };
const BIG_TAG: Size = { width: 270, height: 46 };
const TIMER: Box = { x: 525, y: 14, width: 230, height: 110 };
const BANNER: Box = { x: 475, y: 14, width: 330, height: 112 };
const TV_TIMER: Box = { x: 845, y: 14, width: 230, height: 110 };
const TV_BANNER: Box = { x: 795, y: 14, width: 330, height: 112 };
const HD_SPOTS: Record<string, Spot[]> = {
  '같은 점': [[640, 400], [640, 400], [640, 400], [640, 400]],
  '시작 자리': [[490, 394], [649, 466], [429, 441], [588, 513]],
  '구경 자리': [[340, 418], [393, 442], [446, 466], [499, 490]],
  '뒤쪽 구석': [[543, 146], [569, 158], [522, 161], [549, 173]],
};
const TV_SPOTS: Record<string, Spot[]> = {
  '같은 점': [[960, 600], [960, 600], [960, 600], [960, 600]],
  '시작 자리': [[735, 590], [974, 699], [643, 661], [882, 770]],
  '구경 자리': [[510, 627], [590, 663], [669, 699], [749, 735]],
  '뒤쪽 구석': [[814, 219], [854, 237], [783, 242], [823, 260]],
};

function above([x, y]: Spot, tag: Size): Box {
  return { x: x - tag.width / 2, y: y - tag.height, ...tag };
}

function expectApart(boxes: (Box | null)[], view: Size, walls: Box[], message: string): void {
  const shown = boxes.filter((b) => b !== null);
  shown.forEach((box, i) => {
    for (const other of [...shown.slice(i + 1), ...walls]) expect(overlaps(box, other), `${message} ${JSON.stringify([box, other])}`).toBe(false);
    expect(Math.min(box.x, box.y, view.width - box.x - box.width, view.height - box.y - box.height), `${message} 화면 안`).toBeGreaterThanOrEqual(TAG_EDGE);
  });
}

describe('GD-8 겹치지 않기', () => {
  const cases = [
    { name: '1280×720 시간 상자', view: HD, tag: TAG, walls: [TIMER], spots: HD_SPOTS },
    { name: '1280×720 배너', view: HD, tag: TAG, walls: [BANNER], spots: HD_SPOTS },
    { name: '1920×1080 시간 상자', view: TV, tag: BIG_TAG, walls: [TV_TIMER], spots: TV_SPOTS },
    { name: '1920×1080 배너', view: TV, tag: BIG_TAG, walls: [TV_BANNER], spots: TV_SPOTS },
  ];
  test.each(cases)('$name', ({ name, view, tag, walls, spots }) => {
    for (const [place, heads] of Object.entries(spots)) {
      const boxes = stackTags(heads.map((h) => above(h, tag)), view, walls);
      expect(boxes.every((b) => b !== null)).toBe(true);
      expectApart(boxes, view, walls, `${name} ${place}`);
    }
  });

  test('떨어져 있으면 머리 위 그대로, 붙으면 뒤 번호가 위로 간다', () => {
    const apart = HD_SPOTS['시작 자리'].map((h) => above(h, { width: 60, height: 32 }));
    expect(stackTags(apart, HD)).toEqual(apart);
    const [first, second, third] = stackTags([[640, 400], [650, 410], [640, 390]].map((h) => above(h as Spot, TAG)), HD);
    expect(first).toEqual(above([640, 400], TAG));
    expect(second?.y).toBe(368 - TAG_GAP - TAG.height);
    expect(third?.y).toBe(368 - (TAG_GAP + TAG.height) * 2);
  });

  test('위에 자리가 없으면 아래로 내려온다', () => {
    const [box] = stackTags([above([640, 130], TAG)], HD, [TIMER]);
    expect(box?.y).toBe(TIMER.y + TIMER.height + TAG_GAP);
    const [first, second] = stackTags([above([300, 50], TAG), above([300, 50], TAG)], HD);
    expect([first?.y, second?.y]).toEqual([18, 18 + TAG.height + TAG_GAP]);
  });

  test('왼쪽과 오른쪽 끝에서도 화면 안에 둔다', () => {
    const [left, right] = stackTags([above([20, 300], TAG), above([1270, 300], TAG)], HD);
    expect([left?.x, right?.x]).toEqual([8, 1280 - 8 - TAG.width]);
  });

  test('아주 낮은 창에서도 계산이 끝난다', () => {
    for (const height of [60, 100, 150, 200]) {
      const boxes = stackTags(Array.from({ length: 4 }, () => above([640, 40], TAG)), { width: 1280, height }, [TIMER]);
      expect(boxes).toHaveLength(4);
      for (const box of boxes) expect(Number.isFinite(box?.y)).toBe(true);
    }
  });

  test('없는 사람은 건너뛰고 자리를 차지하지 않는다', () => {
    const want = above([640, 400], TAG);
    expect(stackTags([null, want, null, null], HD)).toEqual([null, want, null, null]);
  });
});

test('GD-8 머리가 화면 밖이면 판이 없다', () => {
  expect([[0, 0], [1280, 720], [640, 300]].every(([x, y]) => inView({ x, y }, HD))).toBe(true);
  expect([[-1, 300], [1281, 300], [640, -1], [640, 721]].some(([x, y]) => inView({ x, y }, HD))).toBe(false);
});

test('밀려난 판은 6px 더 떨어져야 제자리로 돌아온다', () => {
  const base = above([640, 400], TAG);
  const beside = (gap: number) => ({ ...base, x: base.x + TAG.width + gap });
  const lifted = (gap: number, pushed: boolean) => stackTags([base, beside(gap)], HD, [], [false, pushed])[1]?.y !== base.y;
  expect([lifted(-1, false), lifted(0, false), lifted(1, false)]).toEqual([true, false, false]);
  expect([lifted(0, true), lifted(TAG_SLACK - 1, true), lifted(TAG_SLACK, true)]).toEqual([true, true, false]);
});
