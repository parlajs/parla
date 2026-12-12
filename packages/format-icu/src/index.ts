import { mf1ToMessageData } from '@messageformat/icu-messageformat-1';
import { parse } from '@messageformat/parser';
import type { Token } from '@messageformat/parser';
import type { Model } from 'messageformat';

import { marksFor, unmark } from './marks.ts';
import type { Marks } from './marks.ts';
import { normalize } from './normalize.ts';
import { quoteTags } from './tags.ts';
import { check, keepNumbers, limitVariants, selectHashes } from './tokens.ts';

/** The index of `line` and `col` in `source`. */
function indexOf(source: string, { line, col }: { line: number; col: number }): number {
  const lines = source.split('\n').slice(0, line - 1);
  return lines.reduce((sum, text) => sum + text.length + 1, col - 1);
}

/** Ten characters each side of `start`, on one line, as MF2's errors quote. */
function near(source: string, start: number): string {
  const from = Math.max(0, start - 10);
  const text = `${from > 0 ? '…' : ''}${source.slice(from, start + 10)}${start + 10 < source.length ? '…' : ''}`;
  return `: ${JSON.stringify(text)}`;
}

function tokensOf(source: string, marks: Marks): Array<Token> {
  try {
    return parse(quoteTags(source, marks), { strict: false });
  } catch (error) {
    // Past its first line, which ends in `at line 1 col 5:`, the parser quotes the message.
    const [what = ''] = unmark((error as Error).message, marks).split('\n');
    const at = /at line (?<line>\d+) col (?<col>\d+):$/.exec(what)?.groups;
    const start = at && indexOf(source, { line: Number(at['line']), col: Number(at['col']) });
    const negative = start === undefined ? undefined : /^=-\d+/.exec(source.slice(start))?.[0];
    if (negative) {
      throw new Error(`ICU "${negative}" is no key: an exact key is 0 or more`, { cause: error });
    }
    const excerpt = start === undefined ? '' : near(source, start);
    throw new Error(`ICU ${what.replace(/:$/, ' of the message')}${excerpt}`, { cause: error });
  }
}

/** The compiler's `icu` format: parses one message into the MF2 data model, or throws. */
export const icu = {
  name: 'icu',
  parse: (source: string): Model.Message => {
    const marks = marksFor(source);
    const ast = selectHashes(tokensOf(source, marks));
    check(ast);
    limitVariants(ast);
    return normalize(mf1ToMessageData(keepNumbers(ast)), marks);
  },
};
