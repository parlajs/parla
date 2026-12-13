import { parseSync } from 'oxc-parser';

/** Offsets from `start` to `end`. */
export type Range = readonly [start: number, end: number];

/** A template expression's offsets; `handler` when it may hold statements, as Vue's `@click` does. */
export type Expression = readonly [start: number, end: number, handler?: boolean];

/** What a template file holds of code, as its parser found it. */
export interface TemplateParts {
  /** Scripts and frontmatter, copied as they are. */
  readonly scripts: ReadonlyArray<Range>;
  readonly expressions: ReadonlyArray<Expression>;
  /** Whether part of the file could not be read. */
  readonly partial: boolean;
  /** Whether the view parses as TSX: Astro's markup, or a script in `lang="tsx"`. */
  readonly jsx: boolean;
}

/** A template file read as one script, and the template's expressions whose value it uses. */
export interface ScriptView {
  readonly text: string;
  /** The parser's file name, whose extension picks TypeScript or TSX. */
  readonly name: string;
  /** Whether an expression did not parse, or the file's parser gave up on part of it. */
  readonly partial: boolean;
  /** Each expression but a handler's: a load in one is no statement that drops its result. */
  readonly values: Array<Range>;
  readonly scripts: ReadonlyArray<Range>;
}

// Blanks and comments, as Astro's `{/* note */}` holds.
const BLANK = /^(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/[^\n]*(?![^\n]))*$/;

/** How an expression is wrapped to parse alone: `(expr)`, or a handler's statements as `{…}`. */
function wrapping(
  name: string,
  { code, handler }: { code: string; handler: boolean | undefined },
): string | undefined {
  if (parseSync(name, `(${code})`).errors.length === 0) {
    return '()';
  }
  return handler && parseSync(name, `{${code}}`).errors.length === 0 ? '{}' : undefined;
}

/**
 * A template file as one script, every character at its own offset: the scripts, and the template
 * expressions that parse as `;(expr);`, blanks for the rest. `partial` when one did not.
 */
export function scriptView(
  { path, text }: { path: string; text: string },
  parts: TemplateParts,
): ScriptView {
  // By UTF-16 unit, as offsets count: a spread would split by code point.
  const view = Array.from({ length: text.length }, (_, i): string =>
    text[i] === '\n' ? '\n' : ' ',
  );
  const copy = (start: number, end: number): void => {
    for (let i = start; i < end; i += 1) {
      view[i] = text[i] ?? ' ';
    }
  };
  for (const [start, end] of parts.scripts) {
    copy(start, end);
  }
  const name = `${path}.${parts.jsx ? 'tsx' : 'ts'}`;
  // Written in order, so a `)` the next expression's `;` would overwrite makes `(a)(b)`, which parses.
  const written = new Set<number>();
  const values: Array<Range> = [];
  let { partial } = parts;
  for (const [start, end, handler] of parts.expressions.toSorted(([a], [b]) => a - b)) {
    if (BLANK.test(text.slice(start, end))) {
      continue;
    }
    // Parenthesised: `{ on: x }` alone would be a block.
    const wrap = wrapping(name, { code: text.slice(start, end), handler });
    if (wrap === undefined) {
      partial = true;
      continue;
    }
    copy(start, end);
    if (!handler) {
      values.push([start, end]);
    }
    if (start >= 2 && !written.has(start - 2)) {
      view[start - 2] = ';';
    }
    view[start - 1] = wrap.charAt(0);
    view[end] = wrap.charAt(1);
    if (end + 1 < view.length) {
      view[end + 1] = ';';
    }
    written.add(end).add(end + 1);
  }
  return { text: view.join(''), name, partial, values, scripts: parts.scripts };
}
