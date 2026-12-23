// 글자 대비 계산 (계산된 글자색과 조상 배경을 합성해 WCAG 대비를 구함)
import type { Page } from '@playwright/test';

export async function contrastOf(page: Page, selector: string, backdrop: string): Promise<number> {
  return page.evaluate(
    ({ selector, backdrop }) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`missing ${selector}`);
      const parse = (text: string): [number, number, number, number] => {
        const n = (text.match(/[\d.]+/g) ?? []).map(Number);
        return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1];
      };
      const over = (top: number[], base: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3]));
      const layers: number[][] = [];
      for (let node: Element | null = element; node; node = node.parentElement) {
        const layer = parse(getComputedStyle(node).backgroundColor);
        layers.unshift(layer);
        if (layer[3] === 1) break;
      }
      const hex = parseInt(backdrop.slice(1), 16);
      let base = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
      for (const layer of layers) base = over(layer, base);
      const text = over(parse(getComputedStyle(element).color), base);
      const luminance = (c: number[]) => {
        const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [hi, lo] = [luminance(text), luminance(base)].sort((a, b) => b - a);
      return (hi + 0.05) / (lo + 0.05);
    },
    { selector, backdrop },
  );
}

export async function cssColor(page: Page, name: string): Promise<string> {
  return page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name);
}

export async function colorHex(page: Page, selector: string): Promise<string> {
  return page.evaluate((s) => {
    const element = document.querySelector(s);
    if (!element) throw new Error(`missing ${s}`);
    const n = (getComputedStyle(element).color.match(/[\d.]+/g) ?? []).map(Number);
    return `#${n.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  }, selector);
}
