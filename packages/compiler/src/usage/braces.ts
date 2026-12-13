import type { Expression, Range } from './view.ts';

/** Where a comment that starts at `j` ends, or `j` when none does. */
function pastComment(text: string, j: number): number {
  const close = { '//': '\n', '/*': '*/' }[text.slice(j, j + 2)];
  if (close === undefined) {
    return j;
  }
  const end = text.indexOf(close, j + 2);
  return end === -1 ? text.length : end + close.length - 1;
}

/** Each offset outside brackets, strings and comments, a bracket that opens or closes there too. */
function* outside(text: string, [start, end]: Range): Generator<number> {
  let depth = 0;
  let quote: string | undefined;
  for (let j = start; j < end; j += 1) {
    const c = text[j] ?? '';
    const past = quote || c !== '/' ? j : pastComment(text, j);
    if (quote) {
      if (c === '\\') {
        j += 1;
      } else if (c === quote) {
        quote = undefined;
      }
    } else if (c === '"' || c === "'" || c === '`') {
      quote = c;
    } else if (past !== j) {
      j = past;
    } else if ('([{'.includes(c)) {
      if (depth === 0) {
        yield j;
      }
      depth += 1;
    } else if (')]}'.includes(c)) {
      depth -= 1;
      if (depth === 0) {
        yield j;
      }
    } else if (depth === 0) {
      yield j;
    }
  }
}

// A pattern runs code only through a default or a computed key. Read as an expression, most give
// their keys; `{ v = t.a.b() }` fails to parse, which keeps the file's namespaces whole.
export const RUNS = /[=[]/;

/** The expression of one `{…}` whose content runs from `start` to `end`, past a spread's `...`. */
function partOf(text: string, [start, end]: Range): Range {
  const spread = /^\s*\.\.\./.exec(text.slice(start, end))?.[0].length ?? 0;
  return [start + spread, end];
}

/** Where the bracket that opens at `i` closes: unclosed, at the end, which fails to parse. */
export function closingBrace(text: string, i: number): number {
  for (const k of outside(text, [i, text.length])) {
    if (k > i) {
      return k;
    }
  }
  return text.length;
}

/** `{expr}` in Astro markup. */
export function* braceExpressions(
  text: string,
  blocks: ReadonlyArray<Range>,
): Generator<Expression> {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== '{') {
      continue;
    }
    // A script's `don't` would open a string that never closes.
    const block = blocks.find(([from, to]) => from <= i && i < to);
    if (block) {
      i = block[1] - 1;
      continue;
    }
    const j = closingBrace(text, i);
    yield partOf(text, [i + 1, j]);
    i = j;
  }
}
