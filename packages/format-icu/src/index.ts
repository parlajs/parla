import { mf1ToMessageData } from '@messageformat/icu-messageformat-1';
import { parse } from '@messageformat/parser';
import type { PluralCategory, Token } from '@messageformat/parser';
import type { Model } from 'messageformat';

import { markNegativeKeys, marksFor, unmark, unmarkTokens } from './marks.ts';
import type { Marks } from './marks.ts';
import { normalize } from './normalize.ts';
import { quoteTags } from './tags.ts';
import { check, keepNumbers, limitVariants, selectHashes } from './tokens.ts';

const PLURAL_KEYS: Array<string> = ['zero', 'one', 'two', 'few', 'many', 'other'];

/** Ten characters each side of `line` and `col`, on one line, as MF2's errors quote. */
function near(source: string, { line, col }: { line: number; col: number }): string {
  const lines = source.split('\n').slice(0, line - 1);
  const start = lines.reduce((sum, text) => sum + text.length + 1, col - 1);
  const from = Math.max(0, start - 10);
  const text = `${from > 0 ? '…' : ''}${source.slice(from, start + 10)}${start + 10 < source.length ? '…' : ''}`;
  return `: ${JSON.stringify(text)}`;
}

function tokensOf(source: string, marks: Marks): Array<Token> {
  const marked = markNegativeKeys(quoteTags(source, marks), marks);
  // The parser checks plural keys against these, which must include the marked negative ones.
  const keys = [...PLURAL_KEYS, ...(marked.match(new RegExp(`${marks.minus}{2}\\d+`, 'g')) ?? [])];
  try {
    return parse(marked, {
      strict: false,
      cardinal: keys as Array<PluralCategory>,
      ordinal: keys as Array<PluralCategory>,
    });
  } catch (error) {
    // Past its first line, which ends in `at line 1 col 5:`, the parser quotes the message.
    const [what = ''] = unmark((error as Error).message, marks).split('\n');
    const at = /at line (?<line>\d+) col (?<col>\d+):$/.exec(what)?.groups;
    const excerpt = at ? near(source, { line: Number(at['line']), col: Number(at['col']) }) : '';
    throw new Error(`ICU ${what.replace(/:$/, ' of the message')}${excerpt}`, { cause: error });
  }
}

/** The compiler's `icu` format: parses one message into the MF2 data model, or throws. */
export const icu = {
  name: 'icu',
  parse: (source: string): Model.Message => {
    const marks = marksFor(source);
    const ast = unmarkTokens(selectHashes(tokensOf(source, marks)), marks);
    check(ast);
    limitVariants(ast);
    return normalize(mf1ToMessageData(keepNumbers(ast)), marks);
  },
};
