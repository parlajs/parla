import { headParts } from './heads.ts';

/** A template expression's offsets; `handler` when it may hold statements, as Vue's `@click` does. */
export type Expression = readonly [start: number, end: number, handler?: boolean];

/** Offsets from `start` to `end`. */
export type Range = readonly [start: number, end: number];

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

/** Where each `word` outside brackets, after a space, starts and ends. */
function wordsAt(text: string, { range, word }: { range: Range; word: RegExp }): Array<Range> {
  return [...outside(text, range)].flatMap((j): Array<Range> => {
    word.lastIndex = j;
    return /\s/.test(text[j] ?? '') && word.test(text) ? [[j, word.lastIndex]] : [];
  });
}

// A pattern runs code only through a default or a computed key. Read as an expression, most give
// their keys; `{ v = t.a.b() }` fails to parse, which keeps the file's namespaces whole.
export const RUNS = /[=[]/;
// Names alone, which run no code.
const NAMES = /^(?:[\w$\s,{}:]|\.\.\.)*$/;

/** `{#each xs as x, i (x.id)}`: the list, the key, and the pattern where it may run code. */
function eachParts(text: string, [start, end]: Range): Array<Range> {
  const ases = wordsAt(text, { range: [start, end], word: /\sas\s/y }).map(([j]) => j);
  const [first] = ases;
  if (first === undefined) {
    return [[start, end]];
  }
  // A key closes the block, so its `(` is the last outside brackets.
  const open = [...outside(text, [first + 3, end])].findLast((j) => text[j] === '(');
  const close = text.slice(0, end).trimEnd().length - 1;
  const keyed = open !== undefined && text[close] === ')';
  const to = keyed ? open : end;
  // A cast in the list, `rows as any as row`, comes before the pattern's `as`.
  const as = ases.find((j) => j < to && NAMES.test(text.slice(j + 3, to))) ?? first;
  const pattern: Range = [as + 3, to];
  return [
    [start, as],
    ...(NAMES.test(text.slice(...pattern)) ? [] : [pattern]),
    ...(keyed ? [[open + 1, close] as const] : []),
  ];
}

/** `{#await p then v}`: the promise, and the pattern where it may run code. */
function awaitParts(text: string, [start, end]: Range): Array<Range> {
  const [word] = wordsAt(text, { range: [start, end], word: /\s(?:then|catch)\b/y });
  if (word === undefined) {
    return [[start, end]];
  }
  const pattern: Range = [word[1], end];
  return [[start, word[0]], ...(RUNS.test(text.slice(...pattern)) ? [pattern] : [])];
}

/** The expressions of one `{…}` whose content runs from `start` to `end`. */
function partsOf(text: string, [start, end]: Range): Array<Range> {
  const keyword = /^\s*(?:[#:@/]\w+(?:\s+if)?)?/.exec(text.slice(start, end))?.[0] ?? '';
  const from = start + keyword.length;
  switch (keyword.trim()) {
    case '#each':
      return eachParts(text, [from, end]);
    case '#await':
      return awaitParts(text, [from, end]);
    case '#snippet':
      return headParts(text, { range: [from, end], snippet: true });
    case '@const':
      return headParts(text, { range: [from, end], snippet: false });
    case '': {
      // A spread attribute, `{...props}`.
      const spread = /^\s*\.\.\./.exec(text.slice(from, end))?.[0].length ?? 0;
      return [[from + spread, end]];
    }
    default:
      return [[from, end]];
  }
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

/** `{expr}` in Svelte and Astro markup, past a block's keyword: `{#if expr}`, `{@html expr}`. */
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
    yield* partsOf(text, [i + 1, j]);
    i = j;
  }
}
