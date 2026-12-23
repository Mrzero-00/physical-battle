// 시뮬레이션 상태 해시 (양자화 + FNV-1a)
export function quantize(value: number): number {
  return Math.round(value * 10000);
}

export function fnv1a(values: Iterable<number>): string {
  let hash = 0x811c9dc5;
  for (const value of values) {
    let x = value | 0;
    for (let i = 0; i < 4; i++) {
      hash ^= x & 0xff;
      hash = Math.imul(hash, 0x01000193) >>> 0;
      x >>>= 8;
    }
  }
  return hash.toString(16).padStart(8, '0');
}
