const LOW_SURROGATE = /[\uDC00-\uDFFF]/u;

/** Ten characters each side of `start`, on one line, as MF2's errors quote; a pair stays whole. */
export function near(source: string, start: number): string {
  let from = Math.max(0, start - 10);
  let to = start + 10;
  if (from > 0 && LOW_SURROGATE.test(source[from] ?? '')) {
    from -= 1;
  }
  if (LOW_SURROGATE.test(source[to] ?? '')) {
    to += 1;
  }
  const text = `${from > 0 ? '…' : ''}${source.slice(from, to)}${to < source.length ? '…' : ''}`;
  return `: ${JSON.stringify(text)}`;
}
