// GD-8·GD-9 글자 판 쌓기 테스트 (붙어 선 네 사람, 시간 상자와 배너, 큰 창과 낮은 창, 화면 밖, 본인의 눈, 함께 걷기와 스쳐 지나가기)
import { describe, expect, test } from 'vitest';
import { CharacterRig } from '../../src/render/character';
import { PLAYER_COLORS } from '../../src/render/palette';
import { TAG_EDGE, TAG_GAP, TagStack, inView, overlaps, type Box, type Size } from '../../src/render/tagStack';

type Spot = [number, number];

const HD: Size = { width: 1280, height: 720 };
const TV: Size = { width: 1920, height: 1080 };
const TAG: Size = { width: 190, height: 32 };
const NAME: Size = { width: 40, height: 25 };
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
  '뒤쪽 구석의 같은 점': [[543, 146], [543, 146], [543, 146], [543, 146]],
};
const TV_SPOTS: Record<string, Spot[]> = {
  '같은 점': [[960, 600], [960, 600], [960, 600], [960, 600]],
  '시작 자리': [[735, 590], [974, 699], [643, 661], [882, 770]],
  '구경 자리': [[510, 627], [590, 663], [669, 699], [749, 735]],
  '뒤쪽 구석': [[814, 219], [854, 237], [783, 242], [823, 260]],
  '뒤쪽 구석의 같은 점': [[814, 219], [814, 219], [814, 219], [814, 219]],
};
const FRAMES = 90;
const PIXELS = 66.9;

function above([x, y]: Spot, tag: Size): Box {
  return { x: x - tag.width / 2, y: y - tag.height, ...tag };
}

function eyes([x, y]: Spot, view: Size): Box {
  const k = view.height / 720;
  return { x: x - 13 * k, y: y + 30 * k, width: 26 * k, height: 9 * k };
}

function place(spots: Spot[], tag: Size, view: Size, walls: Box[] = []): Box[] {
  return new TagStack().place(spots.map((s) => above(s, tag)), view, walls).map((box) => box ?? expect.fail('판이 없음'));
}

function expectApart(boxes: Box[], view: Size, walls: Box[], message: string): void {
  boxes.forEach((box, i) => {
    for (const other of [...boxes.slice(i + 1), ...walls]) expect(overlaps(box, other), `${message} ${JSON.stringify([box, other])}`).toBe(false);
    expect(Math.min(box.x, box.y, view.width - box.x - box.width, view.height - box.y - box.height), `${message} 화면 안`).toBeGreaterThanOrEqual(TAG_EDGE);
  });
}

function onScreen(x: number, z: number, up = 0): Spot {
  return [640.7 + 53 * x - 40.7 * z, 375.2 + 24 * x + 31.3 * z - PIXELS * up];
}

function random(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

describe('GD-8·GD-9 네 명이 모인 곳', () => {
  const cases = [
    { name: '1280×720 시간 상자', view: HD, tag: TAG, walls: [TIMER], spots: HD_SPOTS },
    { name: '1280×720 배너', view: HD, tag: TAG, walls: [BANNER], spots: HD_SPOTS },
    { name: '1920×1080 시간 상자', view: TV, tag: BIG_TAG, walls: [TV_TIMER], spots: TV_SPOTS },
    { name: '1920×1080 배너', view: TV, tag: BIG_TAG, walls: [TV_BANNER], spots: TV_SPOTS },
  ];
  test.each(cases)('$name: 판끼리도 벽과도 겹치지 않고, 화면 안이고, 본인의 눈을 덮지 않는다', ({ name, view, tag, walls, spots }) => {
    for (const [where, heads] of Object.entries(spots)) {
      for (let n = 1; n <= heads.length; n++) {
        const boxes = place(heads.slice(0, n), tag, view, walls);
        expectApart(boxes, view, walls, `${name} ${where} ${n}명`);
        boxes.forEach((box, i) => expect(overlaps(box, eyes(heads[i], view)), `GD-9 ${name} ${where} ${n}명 P${i + 1}의 눈`).toBe(false));
      }
    }
  });
});

describe('머리 위에 쌓기', () => {
  test('떨어져 있으면 머리 위 그대로, 붙으면 뒤에 선 사람 것이 위로 가고, 나란하면 뒤 번호가 위로 간다', () => {
    const apart = HD_SPOTS['시작 자리'];
    expect(place(apart, { width: 60, height: 32 }, HD)).toEqual(apart.map((h) => above(h, { width: 60, height: 32 })));
    const [behind, front] = place([[640, 390], [650, 400]], TAG, HD);
    expect([front, behind.x, behind.y]).toEqual([above([650, 400], TAG), 640 - TAG.width / 2, 368 - TAG_GAP - TAG.height]);
    expect(place([[640, 400], [640, 400], [640, 400]], TAG, HD).map((b) => b.y)).toEqual([0, 1, 2].map((n) => 368 - (TAG_GAP + TAG.height) * n));
  });

  test('옆에서 다가오는 만큼 서서히 올라가고, 판 높이의 1.5배만큼 떨어지면 그대로다', () => {
    const lift = (gap: number) => 368 - place([[640, 400], [640 + TAG.width + gap, 400]], TAG, HD)[1].y;
    const lifts = Array.from({ length: 49 }, (_, i) => lift(48 - i));
    expect([lift(47) > 0, lifts[0], lifts[48], lift(-60)]).toEqual([true, 0, TAG.height + TAG_GAP, TAG.height + TAG_GAP]);
    expect(Math.max(...lifts.slice(1).map((v, i) => Math.abs(v - lifts[i]))), '1px 다가올 때').toBeLessThan(1);
  });

  test('앞뒤가 바뀌어도 판 높이의 1.5배를 넘게 앞서야 순서를 바꾼다', () => {
    const stack = new TagStack();
    const lower = (ahead: number) => {
      const [a, b] = stack.place([above([640, 400], TAG), above([640, 400 + ahead], TAG)], HD);
      return (a?.y ?? 0) > (b?.y ?? 0) ? 'P1' : 'P2';
    };
    expect([-10, 10, 47, 49, 0, -47, -49].map(lower)).toEqual(['P1', 'P1', 'P1', 'P2', 'P2', 'P2', 'P1']);
  });

  test('한꺼번에 두 사람을 앞질러도 그 프레임에 자리가 다 정해진다', () => {
    const stack = new TagStack();
    const at = (y: number) => stack.place([above([640, 400], TAG), above([640, 410], TAG), above([640, y], TAG)], HD).map((b) => b?.y);
    expect([300, 470, 470].map(at)).toEqual([[338, 378, 268], [338, 378, 438], [338, 378, 438]]);
  });

  test('없는 사람은 건너뛰고 자리를 차지하지 않는다', () => {
    const want = above([640, 400], TAG);
    expect(new TagStack().place([null, want, null, null], HD)).toEqual([null, want, null, null]);
  });

  test('왼쪽과 오른쪽 끝에서도 화면 안에 둔다', () => {
    expect(place([[20, 300], [1270, 300]], TAG, HD).map((b) => b.x)).toEqual([8, 1280 - 8 - TAG.width]);
  });

  test('아주 낮고 좁은 창에서도 계산이 끝나고 화면 안이다', () => {
    for (const height of [60, 100, 150, 200]) for (const width of [220, 1280]) {
      for (const box of place([[110, 40], [110, 40], [110, 40], [110, 40]], TAG, { width, height }, [{ x: 0, y: 14, width, height: 110 }])) {
        expect(Math.min(box.x, box.y, width - box.x - box.width, height - box.y - box.height), `${width}×${height}`).toBeGreaterThanOrEqual(TAG_EDGE);
      }
    }
  });
});

describe('위가 막혔을 때', () => {
  const under = TIMER.y + TIMER.height + TAG_GAP;
  const left = TIMER.x - TAG_GAP - TAG.width / 2;
  const right = TIMER.x + TIMER.width + TAG_GAP + TAG.width / 2;
  const middle = ({ x, width }: Box) => x + width / 2;

  test('안전모 위쪽까지만 내려오고, 더 내려와야 하면 가까운 옆으로 비킨다', () => {
    const at = (x: number, y: number) => place([[x, y]], TAG, HD, [TIMER])[0];
    expect([at(640, under + TAG.height - 24), at(640, under + TAG.height)].map((b) => [middle(b), b.y])).toEqual([[640, under], [640, under]]);
    expect([600, 680].map((x) => at(x, under + TAG.height - 25)).map((b) => [middle(b), b.y])).toEqual([[left, under - 25], [right, under - 25]]);
  });

  test('벽 옆으로 비킨 판도 거기에 다른 판이 다가오는 만큼 서서히 올라간다', () => {
    const y = under + TAG.height - 30;
    const lift = (gap: number) => {
      const [, box] = place([[left - TAG.width - gap, y], [600, y]], TAG, HD, [TIMER]);
      return [middle(box), y - TAG.height - box.y];
    };
    expect([48, 24, 0].map(lift)).toEqual([[left, 0], [left, 20], [left, 40]]);
  });

  test('화면 위 끝에서는 다른 판의 옆에 둔다', () => {
    const [first, second] = place([[300, 50], [320, 50]], TAG, HD);
    expect([first.y, second.y, second.x - first.x]).toEqual([18, 18, TAG.width + TAG_GAP]);
  });

  test('비킨 판은 위가 판 높이의 1.5배만큼 넉넉해지면 돌아오고, 판 너비보다 더 가까운 자리가 생기면 옮긴다', () => {
    const stack = new TagStack();
    const at = (x: number, y: number) => middle(stack.place([above([x, y], TAG)], HD, [TIMER])[0] ?? expect.fail('판이 없음'));
    const blocked = under + TAG.height - 30;
    expect(at(630, blocked)).toBe(left);
    expect([700, 730, 740].map((x) => at(x, blocked)), '왼쪽에서 오른쪽으로 걷기').toEqual([left, left, right]);
    expect(at(640, blocked), '되돌아와도 그대로').toBe(right);
    expect([0, 47, 48, 0].map((room) => at(640, under + TAG.height + room)), '아래로 걷기').toEqual([right, right, 640, 640]);
  });
});

describe('걷는 동안', () => {
  const bob = (() => {
    const rig = new CharacterRig(PLAYER_COLORS[0], 1);
    return Array.from({ length: FRAMES * 2 }, () => {
      rig.update({ mood: 'walk', dt: 1 / 60, moveYaw: 1, cameraYaw: -0.9, interacted: false, focus: null, reduced: false });
      return rig.tagHeight(false) - 0.98;
    });
  })();

  test('둘이 어긋난 걸음으로 함께 걷거나 스쳐 지나가도 판이 떨지 않는다', () => {
    const hops = { 함께: 0, 스침: 0 };
    for (const tag of [TAG, NAME]) for (const apart of [0.4, 0.8, 0.95, 1.1, 1.6]) for (let a = 0; a < 16; a++) for (const step of [0, 4, 8, 13]) for (const way of ['함께', '스침'] as const) {
      const [dx, dz] = [Math.cos((a * Math.PI) / 8) * apart, Math.sin((a * Math.PI) / 8) * apart];
      const stack = new TagStack();
      let was: number[] = [];
      let count = 0;
      for (let f = 0; f < FRAMES; f++) {
        const [mx, mz] = way === '함께' ? [0, 0] : [(3.2 * (f - FRAMES / 2)) / 60, 0];
        const want = [above(onScreen(0, 0, bob[f]), tag), above(onScreen(dx + mx, dz + mz, bob[f + step]), tag)];
        const off = stack.place(want, HD).map((box, i) => (box?.y ?? 0) - want[i].y);
        if (was.length > 0 && off.some((y, i) => Math.abs(y - was[i]) > 15)) count += 1;
        was = off;
      }
      hops[way] = Math.max(hops[way], count);
    }
    expect(hops, '1.5초에 15px 넘게 뛴 횟수의 최댓값').toEqual({ 함께: 0, 스침: 1 });
  });

  test.each([
    ['방의 안내', TAG, TIMER, false, 1],
    ['방의 이름표', NAME, TIMER, false, 1],
    ['구석의 안내', TAG, TIMER, true, 1],
    ['구석의 배너', TAG, BANNER, true, 1],
    ['구석의 이름표', NAME, TIMER, true, 3],
  ] as const)('%s: 네 명이 2분 동안 다녀도 겹치지 않고, 본인의 눈을 덮지 않고, 거의 떨지 않는다', (_, tag, wall, corner, limit) => {
    const next = random(5);
    const spot = () => (corner ? { x: -4.7 + next() * 2, z: -3.7 + next() * 1.4 } : { x: -4.7 + next() * 9.4, z: -3.7 + next() * 7.4 });
    const people = [0, 1, 2, 3].map(() => ({ ...spot(), to: spot(), rest: 0 }));
    const stack = new TagStack();
    const jumps: { at: number; up: number }[][] = [[], [], [], []];
    let was: Spot[] = [];
    let unsettled = 0;
    for (let f = 0; f < 120 * 60; f++) {
      for (const p of people) {
        const [dx, dz] = [p.to.x - p.x, p.to.z - p.z];
        const far = Math.hypot(dx, dz);
        p.rest -= 1 / 60;
        if (far < 0.1) Object.assign(p, { to: spot(), rest: 0.2 + next() * 1.2 });
        else if (p.rest <= 0) Object.assign(p, { x: p.x + (dx / far) * (3.2 / 60), z: p.z + (dz / far) * (3.2 / 60) });
      }
      const heads = people.map((p) => onScreen(p.x, p.z));
      const want = heads.map((h) => above(h, tag));
      const boxes = stack.place(want, HD, [wall]).map((box) => box ?? expect.fail('판이 없음'));
      if (JSON.stringify(stack.place(want, HD, [wall])) !== JSON.stringify(boxes)) unsettled += 1;
      const bad = boxes.some((a, i) => overlaps(a, eyes(heads[i], HD)) || [...boxes.slice(i + 1), wall].some((b) => overlaps(a, b)) || Math.min(a.x, a.y, HD.width - a.x - a.width) < TAG_EDGE);
      if (bad) expect.fail(`${f}번째 프레임 ${JSON.stringify({ heads, boxes })}`);
      const off = boxes.map((b, i): Spot => [b.x - heads[i][0], b.y - heads[i][1]]);
      off.forEach(([x, y], i) => {
        if (was.length === 0) return;
        const [dx, dy] = [x - was[i][0], y - was[i][1]];
        if (Math.hypot(dx, dy) > 15) jumps[i].push({ at: f / 60, up: Math.sign(Math.abs(dy) > Math.abs(dx) ? dy : dx) });
      });
      was = off;
    }
    const shakes = jumps.flatMap((list) => list.filter((a, i) => list[i + 2]?.at - a.at < 1 && a.up === -list[i + 1].up && a.up === list[i + 2].up)).length;
    expect(unsettled, '가만히 있어도 다음 프레임에 자리가 바뀜').toBe(0);
    expect(shakes / 8, '한 사람이 1분에 1초 안에서 오르락내리락한 횟수').toBeLessThan(limit);
  });
});

test('GD-8 머리가 화면 밖이면 판이 없다', () => {
  expect([[0, 0], [1280, 720], [640, 300]].every(([x, y]) => inView({ x, y }, HD))).toBe(true);
  expect([[-1, 300], [1281, 300], [640, -1], [640, 721]].some(([x, y]) => inView({ x, y }, HD))).toBe(false);
});
