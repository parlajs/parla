import type { Model } from 'messageformat';

import { unmark } from './marks.ts';
import type { Marks } from './marks.ts';

const TAG = /<(?<close>\/?)(?<name>[A-Za-z][\w-]*)\s*(?<self>\/?)>/g;

/**
 * `'<` quotes up to the next `'` (FormatJS): `'<b>'` is the text `<b>`, not markup.
 * Inside, what the parser or `splitTags` would read becomes a mark, the apostrophes too.
 */
export function quoteTags(source: string, marks: Marks): string {
  const { lt, open, close, hash, quote } = marks;
  // `''` first: an escaped apostrophe never opens a quote
  return source.replaceAll(/''|'(?<quoted><(?:[^']|'')*)'/g, (match, ...args) => {
    const { quoted } = args.at(-1) as { quoted?: string };
    if (quoted === undefined) {
      return match;
    }
    const text = quoted
      .replaceAll("''", `${quote}'`)
      .replaceAll('<', lt)
      .replaceAll('{', open)
      .replaceAll('}', close)
      .replaceAll('#', hash);
    return `${quote}${text}${quote}`;
  });
}

/** ICU tags (`<link>…</link>`, a FormatJS convention) become MF2 markup. */
export function splitTags(text: string, marks: Marks): Model.Pattern {
  const out: Model.Pattern = [];
  const push = (slice: string): void => {
    out.push(unmark(slice, marks));
  };
  let last = 0;
  for (const m of text.matchAll(TAG)) {
    if (m.index > last) {
      push(text.slice(last, m.index));
    }
    const { close, name = '', self } = m.groups ?? {};
    let kind: Model.Markup['kind'] = 'open';
    if (close) {
      kind = 'close';
    } else if (self) {
      kind = 'standalone';
    }
    out.push({ type: 'markup', kind, name });
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    push(text.slice(last));
  }
  return out;
}
