import type { Token } from '@messageformat/parser';
import type { Model } from 'messageformat';

import { unmark } from './marks.ts';
import type { Marks } from './marks.ts';
import { near } from './near.ts';

// FormatJS's: an ASCII letter, then a custom element name's characters.
const NAME = String.raw`[A-Za-z][\-.0-9_A-Za-z\u00B7\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u037D\u037F-\u1FFF\u200C\u200D\u203F\u2040\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}]*`;
const WS = String.raw`[\t-\r \u0085\u200E\u200F\u2028\u2029]*`;
const OPEN = new RegExp(String.raw`<(?<name>${NAME})${WS}(?<self>/?)>`, 'uy');
const CLOSE = new RegExp(String.raw`</(?<name>${NAME})${WS}>`, 'uy');

interface Tag {
  readonly kind: Model.Markup['kind'];
  readonly name: string;
  readonly end: number;
}

/** The tag at `i`, where FormatJS reads one: a `<` before a letter or `/` must open a tag. */
function tagAt(text: string, { i, marks }: { i: number; marks: Marks }): Tag | undefined {
  if (!/^<[A-Za-z/]/.test(text.slice(i, i + 2))) {
    return undefined;
  }
  const re = text[i + 1] === '/' ? CLOSE : OPEN;
  re.lastIndex = i;
  const m = re.exec(text);
  if (!m) {
    const where = near(unmark(text, marks), i);
    throw new Error(`ICU "<" opens no tag: write <b>…</b>, or '<' for the character${where}`);
  }
  const { name = '', self } = m.groups ?? {};
  let kind: Model.Markup['kind'] = self ? 'standalone' : 'open';
  if (re === CLOSE) {
    kind = 'close';
  }
  return { kind, name, end: i + m[0].length };
}

/** Throws where FormatJS rejects a tag: each closes in the message or case it opens, and `}` ends one. */
export function checkTags(tokens: ReadonlyArray<Token>, marks: Marks): void {
  const open: Array<string> = [];
  for (const token of tokens) {
    if ('cases' in token) {
      for (const c of token.cases) {
        checkTags(c.tokens, marks);
      }
    } else if (token.type === 'content') {
      const text = token.value;
      for (let i = 0; i < text.length; i += 1) {
        if (text[i] !== '<' && text[i] !== '}') {
          continue;
        }
        const name = open.at(-1);
        if (text[i] === '}' && name !== undefined) {
          throw new Error(`ICU "}" ends <${name}>: write '}' for the character`);
        }
        const tag = text[i] === '<' ? tagAt(text, { i, marks }) : undefined;
        if (tag?.kind === 'open') {
          open.push(tag.name);
        } else if (tag?.kind === 'close' && open.pop() !== tag.name) {
          const what = name === undefined ? 'no open tag' : `<${name}>: write </${name}>`;
          throw new Error(`ICU </${tag.name}> closes ${what}${near(unmark(text, marks), i)}`);
        }
        if (tag) {
          i = tag.end - 1;
        }
      }
    }
  }
  const name = open.at(-1);
  if (name !== undefined) {
    throw new Error(`ICU <${name}> is never closed: close it in the same message or case`);
  }
}

/** A text as written: it drops its quotes, where a style keeps them. */
export const plain = (text: string, marks: Marks): string =>
  unmark(text.replaceAll(marks["'"], ''), marks);

/** ICU tags (`<link>…</link>`, a FormatJS convention) become MF2 markup; the text stays marked. */
export function splitTags(text: string, marks: Marks): Model.Pattern {
  const out: Model.Pattern = [];
  let last = 0;
  for (let i = text.indexOf('<'); i !== -1; i = text.indexOf('<', i + 1)) {
    const tag = tagAt(text, { i, marks });
    if (tag) {
      out.push(text.slice(last, i), { type: 'markup', kind: tag.kind, name: tag.name });
      last = tag.end;
    }
  }
  out.push(text.slice(last));
  return out;
}
