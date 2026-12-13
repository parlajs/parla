import { mf1ToMessageData } from '@messageformat/icu-messageformat-1';
import { parse } from '@messageformat/parser';
import type { Token } from '@messageformat/parser';
import type { Model } from 'messageformat';

import { convert } from './convert.ts';
import { marksFor } from './marks.ts';
import type { Marks } from './marks.ts';
import { near } from './near.ts';
import { joinNested } from './nested.ts';
import { normalize } from './normalize.ts';
import { quote } from './quotes.ts';
import { splitSelectors, unalias } from './selectors.ts';
import { checkTags } from './tags.ts';
import { check, keepNumbers, selectorsIn } from './tokens.ts';
import { limitVariants } from './variants.ts';

/** The index of `line` and `col` in `source`. */
function indexOf(source: string, { line, col }: { line: number; col: number }): number {
  const lines = source.split('\n').slice(0, line - 1);
  return lines.reduce((sum, text) => sum + text.length + 1, col - 1);
}

function tokensOf(source: string, marks: Marks): Array<Token> {
  const quoted = quote(source, marks);
  try {
    return parse(quoted, { strict: false });
  } catch (error) {
    // Past its first line, which ends in `at line 1 col 5:`, the parser quotes the message.
    const [what = ''] = (error as Error).message.split('\n');
    const at = /at line (?<line>\d+) col (?<col>\d+):$/.exec(what)?.groups;
    const start = at && indexOf(source, { line: Number(at['line']), col: Number(at['col']) });
    const excerpt = start === undefined ? '' : near(source, start);
    throw new Error(`ICU ${what.replace(/:$/, ' of the message')}${excerpt}`, { cause: error });
  }
}

/** The compiler's `icu` format: parses one message into the MF2 data model, or throws. */
export const icu = {
  name: 'icu',
  parse: (source: string): Model.Message => {
    const marks = marksFor(source);
    const ast = tokensOf(source, marks);
    check(ast);
    checkTags(ast, marks);
    // Most messages have no selector, or one, so nothing to join, split or alias.
    const [only, ...more] = selectorsIn(ast);
    if (only === undefined) {
      return normalize(mf1ToMessageData(ast), marks);
    }
    if (more.length === 0) {
      limitVariants(only.cases.length);
      return normalize(convert(keepNumbers(ast)), marks);
    }
    const { tokens, aliases } = splitSelectors(joinNested(keepNumbers(ast)));
    return normalize(unalias(convert(tokens), aliases), marks);
  },
};
