// CL-6·CL-8·GD-8 클립 화면 테스트 (글자 크기·자리·대비·이름표 겹침·깜빡임·줄바꿈, 카메라 맞춤)
import { describe, expect, test } from 'vitest';
import { CLIP_CARD, CLIP_SIZE, fitClip, layoutClip, type ClipView, type Label, type Plate } from '../../src/render/clipOverlay';
import { CLIP_COLORS, PLAYER_COLORS } from '../../src/render/palette';
import { inView } from '../../src/render/tagStack';
import { REASON_TEXT } from '../../src/ui/Screens';

const measure = (text: string, size: number) => [...text].reduce((sum, c) => sum + (/[가-힣★]/.test(c) ? 0.92 : c === ' ' ? 0.3 : 0.62), 0) * size;
const RUN: ClipView = { goal: '할아버지 깨우기', stages: 12, fast: false, heads: [], calls: [], grandpa: null, stuck: null, card: null };
const CARD: ClipView = { ...RUN, card: { success: true, stars: 2, reason: REASON_TEXT.wind, help: 'P4의 박수가 살렸어요!' } };
const NO_REACH = '연쇄가 목표까지 닿지 못했어요';

const layout = (view: Partial<ClipView>, base = RUN) => layoutClip({ ...base, ...view }, measure);
const texts = (plates: Plate[]) => plates.flatMap((p) => p.runs.map((r) => ({ text: r.text, size: r.size })));
const overlap = (a: Plate, b: Plate) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function expectInside(plates: Plate[]) {
  for (const p of plates) {
    expect(p.x, p.runs[0]?.text).toBeGreaterThanOrEqual(0);
    expect(p.y, p.runs[0]?.text).toBeGreaterThanOrEqual(0);
    expect(p.x + p.width, p.runs[0]?.text).toBeLessThanOrEqual(CLIP_SIZE.width);
    expect(p.y + p.height, p.runs[0]?.text).toBeLessThanOrEqual(CLIP_SIZE.height);
    for (const r of p.runs) {
      expect(r.x, r.text).toBeGreaterThanOrEqual(p.x);
      expect(r.x + r.width, r.text).toBeLessThanOrEqual(p.x + p.width + 1e-6);
      expect(r.y - r.size * 0.8, r.text).toBeGreaterThanOrEqual(p.y);
      expect(r.y, r.text).toBeLessThanOrEqual(p.y + p.height);
    }
  }
}

describe('CL-8 작동 부분의 글자', () => {
  const heads = [300, 340, 380, 420].map((x) => ({ x, y: 300 }));
  const busy = { heads, calls: [{ player: 3, label: '박수' }, { player: 0, label: '입김' }], grandpa: { x: 900, y: 200, awake: false } };

  test('정한 글자가 정한 크기로 모두 있다', () => {
    expect(texts(layout(busy)).sort((a, b) => a.text.localeCompare(b.text))).toEqual(
      [
        { text: '목표: 할아버지 깨우기', size: 48 },
        { text: '연쇄', size: 44 },
        { text: '12', size: 72 },
        { text: '단계', size: 44 },
        ...[1, 2, 3, 4].map((n) => ({ text: `P${n}`, size: 36 })),
        { text: 'P1 입김!', size: 64 },
        { text: 'P4 박수!', size: 64 },
        { text: 'Zzz', size: 44 },
        { text: '인간 장치', size: 44 },
      ].sort((a, b) => a.text.localeCompare(b.text)),
    );
    expect(texts(layout({ grandpa: { x: 900, y: 200, awake: true } }))).toContainEqual({ text: '!', size: 44 });
  });

  test('빨리 감는 동안에는 개입 문구 자리에 표시가 있고 다른 판과 겹치지 않는다', () => {
    const plates = layout({ calls: busy.calls, fast: true });
    expect(texts(plates)).toContainEqual({ text: '빨리 감기 »', size: 64 });
    expectInside(plates);
    plates.forEach((a, i) => plates.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.runs[0].text} ${b.runs[0].text}`).toBe(false)));
    expect(texts(layout({ fast: true }, CARD)).some((t) => t.text.startsWith('빨리')), '카드에는 없음').toBe(false);
  });

  test('나란히 서도 이름표끼리 겹치지 않고, 뒤 번호가 위로 간다', () => {
    const tags = layout({ heads }).filter((p) => /^P\d$/.test(p.runs[0].text));
    expect(tags.map((t) => t.runs[0].text)).toEqual(['P1', 'P2', 'P3', 'P4']);
    tags.forEach((a, i) => tags.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.runs[0].text} ${b.runs[0].text}`).toBe(false)));
    expect(tags[1].y).toBeLessThan(tags[0].y);
    const apart = layout({ heads: [100, 300, 500, 700].map((x) => ({ x, y: 300 })) }).filter((p) => /^P\d$/.test(p.runs[0].text));
    expect(new Set(apart.map((t) => t.y)).size, '떨어져 있으면 같은 높이').toBe(1);
    const high = layout({ heads: heads.map(({ x }, i) => ({ x: x + 300, y: i === 0 ? 60 : 20 })) }).filter((p) => /^P\d$/.test(p.runs[0].text));
    expect(high).toHaveLength(4);
    expectInside(high);
    high.forEach((a, i) => high.slice(i + 1).forEach((b) => expect(overlap(a, b), `맨 위에서 ${a.runs[0].text} ${b.runs[0].text}`).toBe(false)));
  });

  test('화면 밖 사람의 이름표는 빼고, 가장자리에서는 안으로 밀어 넣는다', () => {
    const shown = layout({ heads: [{ x: -5, y: 300 }, { x: 640, y: 725 }, { x: 2, y: 300 }, { x: 1279, y: 700 }] });
    expect(texts(shown).filter((t) => /^P\d$/.test(t.text)).map((t) => t.text)).toEqual(['P3', 'P4']);
    expectInside(shown);
  });

  test('개입 문구는 아래 가운데에 번호 순서로 한 줄에 둘씩 놓이고, 테두리가 그 사람의 색이다', () => {
    const people = [3, 1, 0, 2];
    for (const [count, rows] of [[1, [1]], [2, [2]], [3, [2, 1]], [4, [2, 2]]] as const) {
      const calls = layout({ calls: people.filter((p) => p < count).map((player) => ({ player, label: '박수' })) }).filter((p) => p.runs[0].size === 64);
      expect(calls.map((c) => c.runs[0].text)).toEqual(['P1 박수!', 'P2 박수!', 'P3 박수!', 'P4 박수!'].slice(0, count));
      expect(calls.map((c) => c.border)).toEqual(PLAYER_COLORS.slice(0, count));
      const lines = [...new Set(calls.map((c) => c.y))].map((y) => calls.filter((c) => c.y === y));
      expect(lines.map((line) => line.length), `${count}명`).toEqual(rows);
      for (const line of lines) expect((line[0].x + line[line.length - 1].x + line[line.length - 1].width) / 2, '줄마다 가운데').toBeCloseTo(CLIP_SIZE.width / 2, 6);
      expect(lines.at(-1)?.[0].y, '아래 여백 28').toBeCloseTo(CLIP_SIZE.height - 28 - 64 * 1.3, 6);
      calls.forEach((a, i) => calls.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.runs[0].text} ${b.runs[0].text}`).toBe(false)));
    }
  });

  test('모든 판이 화면 안에 있고, 목표·단계·개입·게임 이름 판끼리 겹치지 않는다', () => {
    const plates = layout(busy);
    expectInside(plates);
    const fixed = plates.filter((p) => !/^(P\d|Zzz)$/.test(p.runs[0].text));
    expect(fixed).toHaveLength(5);
    fixed.forEach((a, i) => fixed.slice(i + 1).forEach((b) => expect(overlap(a, b), `${a.runs[0].text} ${b.runs[0].text}`).toBe(false)));
  });

  test('할아버지의 소리는 다른 판에 가려지면 뺀다', () => {
    const at = (x: number, y: number) => texts(layout({ calls: [{ player: 1, label: '입김' }], grandpa: { x, y, awake: false } })).some((t) => t.text === 'Zzz');
    expect([at(900, 300), at(600, 590), at(100, 60)]).toEqual([true, false, false]);
  });

  test('할아버지의 소리는 화면 끝에 걸려 미끄러져도 보인다', () => {
    const labels = new Map<string, Label>();
    const shown = [1275, 1245, 1215].map((x, f) => texts(layoutClip({ ...RUN, grandpa: { x, y: 400, awake: false } }, measure, f / 60, labels)).some((t) => t.text === 'Zzz'));
    expect(shown).toEqual([true, true, true]);
  });

  test('할아버지의 소리는 바로 옆 사람의 이름표나 머리를 덮으면 뺀다', () => {
    const shown = (head: { x: number; y: number }, solo = false) => texts(layout({ heads: [head], solo, grandpa: { x: 900, y: 300, awake: true } })).map((t) => t.text);
    for (const [y, what] of [[330, '이름표'], [250, '머리']] as const) {
      expect(shown({ x: 900, y }), what).toContain('P1');
      expect([shown({ x: 900, y }).includes('!'), shown({ x: 700, y }).includes('!')], what).toEqual([false, true]);
    }
    expect([70, 80].map((dx) => shown({ x: 900 + dx, y: 250 }).includes('!')), '1.9배로 당긴 머리의 폭').toEqual([false, true]);
    expect([shown({ x: 900, y: 250 }, true), shown({ x: 900, y: 370 }, true)].map((t) => [t.includes('!'), t.includes('P1')]), '혼자면 이름표가 없고 머리만 피함').toEqual([[false, false], [true, false]]);
  });

  test('다른 판에 가려질 이름표는 뺀다', () => {
    const calls = [{ player: 0, label: '점프' }];
    const names = (x: number, y: number) => texts(layout({ heads: [{ x, y }, { x: 640, y: 360 }], calls })).filter((t) => t.size === 36).map((t) => t.text);
    expect(names(200, 300), '비어 있는 곳').toEqual(['P1', 'P2']);
    for (const [x, y, plate] of [[200, 120, '목표'], [1160, 130, '단계'], [90, 700, '게임 이름'], [640, 660, '개입 문구']] as const) expect(names(x, y), plate).toEqual(['P2']);
  });

  test('위로 쌓은 자리만 가려지면 머리 바로 위에 두고, 거기에 다른 이름표가 있으면 뺀다', () => {
    const row = (y: number, xs: number[]) => layout({ heads: xs.map((x) => ({ x, y })) }).filter((p) => p.runs[0].size === 36).map((p) => [p.runs[0].text, Math.round(y - p.y)]);
    expect([row(160, [200, 230, 290]), row(200, [200, 230, 330, 340])]).toEqual([[['P1', 55], ['P3', 55]], [['P1', 55], ['P3', 55]]]);
  });

  test('가려졌던 글자는 제 높이보다 멀리 벗어난 지 1초가 지나야 돌아와서 깜빡이지 않는다', () => {
    const labels = new Map<string, Label>();
    const [under, near, free, away, beside] = [[200, 120], [200, 170], [640, 300], [400, 500], [900, 250]].map(([x, y]) => ({ x, y }));
    const at = (seconds: number, p1: typeof free, p2 = away, awake = false) =>
      texts(layoutClip({ ...RUN, heads: [p1, p2], grandpa: { x: 900, y: 300, awake } }, measure, seconds, labels)).map((t) => t.text).filter((t) => /^(P\d|Zzz|!)$/.test(t)).join(' ');
    expect(at(0, near), '가려진 적이 없으면 판 가까이에서도 보임').toBe('P1 P2 Zzz');
    expect(at(0.2, under)).toBe('P2 Zzz');
    expect(at(1.1, free), '0.9초').toBe('P2 Zzz');
    expect(at(1.2, under), '다시 가려지면 처음부터 셈').toBe('P2 Zzz');
    expect(at(2.1, free)).toBe('P2 Zzz');
    expect(at(2.2, free), '1초').toBe('P1 P2 Zzz');
    expect(at(2.3, near), '돌아온 뒤에는 다시 판 가까이까지').toBe('P1 P2 Zzz');
    expect([at(3, under), at(3.9, near), at(4.5, near), at(5.4, free), at(5.5, free)], '빠진 동안 판에서 제 높이 안쪽이면 벗어난 것이 아님').toEqual(['P2 Zzz', 'P2 Zzz', 'P2 Zzz', 'P2 Zzz', 'P1 P2 Zzz']);
    expect([at(6, free, beside), at(6.5, free)], '옆 사람에게 가려진 소리').toEqual(['P1 P2', 'P1 P2']);
    expect(at(6.6, free, away, true), '깨어난 순간의 소리는 다른 글자라 바로 보임').toBe('P1 P2 !');
  });
});

describe('GD-8 이름표가 튀지 않는다', () => {
  const nameOf = (plates: Plate[], player: number) => plates.find((p) => p.runs[0].text === `P${player + 1}`);

  test('한 프레임에 15px 넘게 옮겨야 하면 뺐다가 1초 뒤 새 자리에 보여 준다', () => {
    const labels = new Map<string, Label>();
    const tag = (seconds: number, x: number) => nameOf(layoutClip({ ...RUN, heads: [{ x: 640, y: 300 }, { x, y: 300 }] }, measure, seconds, labels), 1);
    const up = Array.from({ length: 13 }, (_, f) => 300 - (tag(f / 60, 820 - f * 15)?.y ?? NaN));
    const steps = up.slice(1).map((v, f) => v - up[f]);
    expect([up[12] - up[0] > 50, Math.min(...steps) >= 0, Math.max(...steps) > 10, Math.max(...steps) <= 15], '한 프레임에 15px씩 다가오면 사라지지 않고 서서히 올라감').toEqual([true, true, true, true]);
    expect([tag(0.3, 900), tag(1.2, 900), tag(1.3, 900)].map((t) => t && 300 - t.y), '갑자기 멀어지면').toEqual([undefined, undefined, up[0]]);
  });

  test('화면 밖에 나갔다 돌아온 사람의 이름표는, 자리가 멀어졌거나 나가기 전에 가려졌어도 바로 보인다', () => {
    const shown = (path: [number, number][]) => {
      const labels = new Map<string, Label>();
      return path.map(([x, y], f) => nameOf(layoutClip({ ...RUN, heads: [{ x, y }] }, measure, f / 60, labels), 0) !== undefined);
    };
    expect(shown([[1180, 715], [1220, 730], [1262, 715]]), '나간 자리에서 멀리 돌아옴').toEqual([true, false, true]);
    expect(shown([[1180, 400], [1300, 400], [1262, 400]]), '오른쪽으로 나갔다 돌아옴').toEqual([true, false, true]);
    expect(shown([[100, 400], [-20, 400], [18, 400]]), '왼쪽으로 나갔다 돌아옴').toEqual([true, false, true]);
    expect(shown([[1160, 130], [1160, -5], [640, 300]]), '판에 가려진 채 나감').toEqual([false, false, true]);
    expect(shown([[1160, 130], [1160, -5], [1160, 130], [640, 300]]), '판에 가려지는 자리로 돌아오면 그때부터 다시 셈').toEqual([false, false, false, false]);
  });

  test('카메라가 어디서 어떻게 당기든, 보이는 이름표는 머리에서 본 자리가 한 프레임에 15px 넘게 바뀌지 않는다', () => {
    let seed = 3;
    const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    let [shown, hidden, climbed, returned] = [0, 0, 0, 0];
    for (let n = 0; n < 200; n++) {
      const spots = [0, 1, 2, 3].map(() => ({ x: (random() - 0.5) * 260, y: (random() - 0.5) * 160 }));
      const middle = { x: 300 + random() * 680, y: 40 + random() * 560 };
      const labels = new Map<string, Label>();
      const was: ({ x: number; y: number } | null)[] = [null, null, null, null];
      const left = was.map(() => -Infinity);
      const out = was.map(() => false);
      for (let f = 0; f < 180; f++) {
        const zoom = 1.45 - 0.45 * Math.cos((f / 90) * Math.PI);
        const heads = spots.map((s) => ({ x: middle.x + s.x * zoom, y: middle.y + s.y * zoom }));
        const plates = layoutClip({ ...RUN, heads }, measure, f / 60, labels);
        heads.forEach((head, i) => {
          if (!inView(head, CLIP_SIZE)) {
            [was[i], left[i], out[i]] = [null, -Infinity, f > 0];
            return;
          }
          const plate = nameOf(plates, i);
          if (out[i]) {
            expect(plate !== undefined, `${n}번째 배치 ${f}번째 프레임 P${i + 1}이 화면으로 돌아온 때`).toBe(nameOf(layoutClip({ ...RUN, heads }, measure), i) !== undefined);
            [out[i], returned] = [false, returned + 1];
          }
          const now = plate ? { x: plate.x - head.x, y: plate.y - head.y } : null;
          const before = was[i];
          if (now && before) expect(Math.hypot(now.x - before.x, now.y - before.y), `${n}번째 배치 ${f}번째 프레임 P${i + 1}`).toBeLessThanOrEqual(15);
          if (now && !before) expect((f - left[i]) / 60, `${n}번째 배치 P${i + 1}이 돌아온 때`).toBeGreaterThanOrEqual(1 - 1e-6);
          if (!now && before) left[i] = f;
          if (now) shown += 1;
          else hidden += 1;
          if (now && now.y < -100) climbed += 1;
          was[i] = now;
        });
      }
    }
    expect([shown / (shown + hidden) > 0.7, climbed > 1000, returned > 10], '대부분 보이고, 위로 쌓이는 배치와 화면으로 돌아오는 사람도 들어 있음').toEqual([true, true, true]);
  });
});

describe('CL-8 마무리 카드', () => {
  test('제목, 별, 이유, 도움 한 줄, 단계, 게임 이름이 정한 크기로 카드 안에 있다', () => {
    const plates = layout({}, CARD);
    expect(plates).toHaveLength(1);
    expect(plates[0]).toMatchObject(CLIP_CARD);
    expectInside(plates);
    const all = texts(plates);
    expect(all).toContainEqual({ text: '성공!', size: 104 });
    expect(all.filter((t) => t.text === '★')).toEqual(Array.from({ length: 3 }, () => ({ text: '★', size: 88 })));
    expect(all.filter((t) => t.size === 44).map((t) => t.text).join(' ')).toBe(`${REASON_TEXT.wind} 연쇄 12단계`);
    expect(all.filter((t) => t.size === 48).map((t) => t.text).join(' ')).toBe('P4의 박수가 살렸어요!');
    expect(all.at(-1)).toEqual({ text: '인간 장치', size: 56 });
  });

  test('별은 받은 수만큼 채운다', () => {
    const filled = (stars: number) => layout({ card: { success: stars > 0, stars, reason: '', help: '' } })[0].runs.filter((r) => r.text === '★').map((r) => r.color === CLIP_COLORS.gold);
    expect([0, 1, 2, 3].map(filled)).toEqual([[false, false, false], [true, false, false], [true, true, false], [true, true, true]]);
  });

  test('가장 긴 문구도 줄을 바꿔 카드 안에 들어가고 줄끼리 겹치지 않는다', () => {
    for (const reason of [...Object.values(REASON_TEXT), NO_REACH]) {
      const plates = layout({ card: { success: false, stars: 0, reason, help: '가만히 뒀으면 성공이었어요!' } });
      expectInside(plates);
      const rows = [...new Map(plates[0].runs.map((r) => [r.y, r])).values()].sort((a, b) => a.y - b.y);
      rows.slice(1).forEach((r, i) => expect(r.y - rows[i].y, `${rows[i].text} / ${r.text}`).toBeGreaterThanOrEqual(r.size));
    }
  });

  test('실패한 마무리에는 끊긴 자리에 문구가 있고 카드에 가리지 않는다', () => {
    const plates = layout({ stuck: { x: 630, y: 300 }, card: { success: false, stars: 0, reason: NO_REACH, help: '' } });
    const stuck = plates.find((p) => p.runs[0].text === '여기서 끊겼어요');
    expect(stuck?.runs[0].size).toBe(44);
    expect((stuck?.x ?? 0) + (stuck?.width ?? 0)).toBeLessThanOrEqual(CLIP_CARD.x);
    expectInside(plates);
    expect(texts(plates).map((t) => t.text), '도움이 없으면 빈 줄도 없음').not.toContain('');
  });
});

test('CL-8 별을 뺀 모든 글자의 대비가 4.5 이상이다', () => {
  const views = [
    layout({ heads: [{ x: 300, y: 300 }], calls: [{ player: 0, label: '점프' }], grandpa: { x: 900, y: 200, awake: false } }),
    layout({ grandpa: { x: 900, y: 200, awake: true } }),
    layout({}, CARD),
    layout({ stuck: { x: 300, y: 300 }, card: { success: false, stars: 0, reason: NO_REACH, help: '가만히 뒀으면 성공이었어요!' } }),
  ];
  for (const p of views.flat()) for (const r of p.runs) if (r.text !== '★') expect(contrast(r.color, p.fill), r.text).toBeGreaterThanOrEqual(4.5);
});

describe('CL-6 카메라 맞춤', () => {
  const PIXELS = 75;
  const placed = (points: { x: number; y: number }[], calls = 0) => {
    const { x, y, zoom } = fitClip(points, PIXELS, calls);
    return points.map((p) => ({ x: CLIP_SIZE.width / 2 + (p.x - x) * zoom * PIXELS, y: CLIP_SIZE.height / 2 - (p.y - y) * zoom * PIXELS }));
  };

  test('가까운 점들은 1.9배까지만 당기고 가운데에 둔다', () => {
    expect(fitClip([{ x: 1, y: 2 }], PIXELS, 0)).toEqual({ x: 1, y: 2, zoom: 1.9 });
    expect(fitClip([{ x: 0, y: 0 }, { x: 1, y: 1 }], PIXELS, 2)).toEqual({ x: 0.5, y: 0.5, zoom: 1.9 });
  });

  test('떨어진 점들은 글자 판을 뺀 영역에 모두 들어오는 가장 큰 배율로 담는다', () => {
    for (const points of [[{ x: -4, y: 0 }, { x: 5, y: 1 }], [{ x: 0, y: -2 }, { x: 1, y: 3 }], [{ x: -3, y: -1 }, { x: 2, y: 3 }, { x: 4, y: 0 }]]) {
      const at = placed(points);
      const { zoom } = fitClip(points, PIXELS, 0);
      expect(zoom).toBeGreaterThan(1);
      expect(zoom).toBeLessThan(1.9);
      for (const p of at) {
        expect(p.x).toBeGreaterThanOrEqual(60 - 1e-6);
        expect(p.x).toBeLessThanOrEqual(CLIP_SIZE.width - 60 + 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(130 - 1e-6);
        expect(p.y).toBeLessThanOrEqual(CLIP_SIZE.height - 130 + 1e-6);
      }
      const touches = at.some((p) => Math.abs(p.x - 60) < 1e-6) || at.some((p) => Math.abs(p.y - 130) < 1e-6);
      expect(touches, '더 키우면 넘침').toBe(true);
    }
  });

  test('방 끝에서 끝까지 떨어져도 1배보다 줄이지 않는다', () => {
    expect(fitClip([{ x: -9, y: -4 }, { x: 9, y: 4 }], PIXELS, 0)).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  test('몇 명이 함께 개입해도 담은 점이 글자 판에 가리지 않고, 문구가 두 줄이면 그만큼 위로 올린다', () => {
    const groups = [[{ x: 1, y: 2 }], [{ x: -1, y: 0 }, { x: 1, y: 1.2 }], [{ x: 0, y: -2 }, { x: 0.5, y: 3 }], [{ x: -5, y: 1 }, { x: 0, y: -2 }, { x: 5, y: 2 }]];
    for (const calls of [0, 1, 2, 3, 4]) {
      const plates = layout({ calls: Array.from({ length: calls }, (_, player) => ({ player, label: '점프' })) });
      const room = calls > 2 ? 211 : 130;
      for (const points of groups) {
        const at = placed(points, calls);
        for (const p of at) {
          expect(plates.filter((b) => overlap(b, { ...b, ...p, width: 0, height: 0 })).map((b) => b.runs[0].text), `${calls}명 ${JSON.stringify(p)}`).toEqual([]);
          expect(p.y, `${calls}명 위`).toBeGreaterThanOrEqual(130 - 1e-6);
          expect(p.y, `${calls}명 아래`).toBeLessThanOrEqual(CLIP_SIZE.height - room + 1);
        }
        const [top, bottom] = [Math.min(...at.map((p) => p.y)), Math.max(...at.map((p) => p.y))];
        expect(Math.abs((top + bottom) / 2 - (130 + CLIP_SIZE.height - room) / 2), `${calls}명 빈 곳의 가운데`).toBeLessThan(1);
      }
    }
  });
});
