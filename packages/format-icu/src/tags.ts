import type { Model } from 'messageformat';

import { unmark } from './marks.ts';
import type { Marks } from './marks.ts';

const TAG = /<(?<close>\/?)(?<name>[A-Za-z][\w-]*)\s*(?<self>\/?)>/g;

/** ICU tags (`<link>…</link>`, a FormatJS convention) become MF2 markup. */
export function splitTags(text: string, marks: Marks): Model.Pattern {
  const out: Model.Pattern = [];
  const push = (slice: string): void => {
    // A text drops its quotes, where a style keeps them.
    out.push(unmark(slice.replaceAll(marks["'"], ''), marks));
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
