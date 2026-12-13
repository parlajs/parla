import { parseSync } from 'oxc-parser';

import { blocksOf } from './blocks.ts';
import { braceExpressions, closingBrace, RUNS } from './braces.ts';
import type { Expression, Range } from './braces.ts';

const MUSTACHE = /\{\{(?<expr>[\s\S]*?)\}\}/g;
// A value may go unquoted, `:title=t.a.title()`, and `.title` binds a DOM property. An attribute
// may follow a quote with no space, `class="a":title="…"`.
const DIRECTIVE =
  /(?<=[\s"'])(?<name>v-[\w-]+|[:@#.])[^\s=>]*\s*=\s*(?:(?<quote>["'])(?<expr>[\s\S]*?)\k<quote>|(?<bare>[^\s"'=<>`]+))/g;
// A dynamic argument, `:[name]="…"`, is an expression of its own.
const DYNAMIC = /(?<=[\s"'])(?:v-[\w-]+:|[:@#.])\[(?<expr>[^\]\s]*)\]/g;
const LOOP = /^(?<alias>[\s\S]*?)\s+(?:in|of)\s/;
// Vue 3.4's same-name shorthand, `:t`, `v-bind:t` or `:t.prop`, reads the variable its argument names.
const SHORTHAND = /(?<=[\s"'])(?<prefix>:|v-bind:)(?<arg>[\w$-]+)(?:\.[\w-]+)*(?=[\s/>])(?!\s*=)/g;
// Svelte's `bind:t` binds the variable it names.
const BIND = /(?<=\s)bind:(?<arg>[\w$]+)(?=[\s/>])(?!\s*=)/g;
// A template in Pug or another language, or in another file, whose expressions the scan cannot find.
const FOREIGN = /<template\b[^>]*\s(?:lang\s*=\s*(?!["']?html\b)|src\s*=)/;

const within = (ranges: ReadonlyArray<Range>, at: number): boolean =>
  ranges.some(([from, to]) => from <= at && at < to);

interface Tags {
  readonly tags: ReadonlyArray<Range>;
  readonly values: ReadonlyArray<Range>;
}

/**
 * Each match of `pattern` that starts at an attribute's name, past the quoted values: one that
 * starts in `href="?q="` would take the next attribute as its value.
 */
function* attributes(
  text: string,
  { pattern, tags, values }: Tags & { pattern: RegExp },
): Generator<RegExpExecArray> {
  const search = new RegExp(pattern.source, 'g');
  for (let match = search.exec(text); match; match = search.exec(text)) {
    const { index } = match;
    const value = values.find(([from, to]) => from <= index && index < to);
    if (value || !within(tags, index)) {
      search.lastIndex = value ? value[1] : index + 1;
    } else {
      yield match;
    }
  }
}

/** Each attribute that reads the variable it names, as `arg`. */
function* shorthands(text: string, found: Tags & { pattern: RegExp }): Generator<Expression> {
  for (const match of attributes(text, found)) {
    const { prefix = 'bind:', arg = '' } = match.groups ?? {};
    const start = match.index + prefix.length;
    yield [start, start + arg.length];
  }
}

/** `{{ expr }}`, directive values and dynamic arguments in a Vue template. */
function* vueExpressions(text: string, { tags, values }: Tags): Generator<Expression> {
  for (const match of text.matchAll(MUSTACHE)) {
    const expr = match.groups?.['expr'] ?? '';
    yield [match.index + 2, match.index + 2 + expr.length];
  }
  for (const match of attributes(text, { pattern: DIRECTIVE, tags, values })) {
    const { name, quote, expr = '', bare = '' } = match.groups ?? {};
    const value = quote ? expr : bare;
    const end = match.index + match[0].length - (quote ? 1 : 0);
    const start = end - value.length;
    // A slot's parameters and `v-for`'s alias are patterns: read only where they may run code.
    if (name === '#' || name === 'v-slot') {
      if (RUNS.test(value)) {
        yield [start, end];
      }
      continue;
    }
    const loop = name === 'v-for' ? LOOP.exec(value) : null;
    const alias = loop?.groups?.['alias'] ?? '';
    if (RUNS.test(alias)) {
      yield [start, start + alias.length];
    }
    yield [start + (loop?.[0].length ?? 0), end, name === '@' || name === 'v-on'];
  }
  for (const match of attributes(text, { pattern: DYNAMIC, tags, values })) {
    const expr = match.groups?.['expr'] ?? '';
    const end = match.index + match[0].length - 1;
    yield [end - expr.length, end];
  }
  yield* shorthands(text, { pattern: SHORTHAND, tags, values });
}

// Blanks and comments, as Astro's `{/* note */}` holds.
const BLANK = /^(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/[^\n]*(?![^\n]))*$/;
const CSS_BINDING = /v-bind\s*\(/g;

/** Each `v-bind(expr)` of a Vue style, past the quotes Vue strips: `v-bind('t.a.x()')`. */
function* cssBindings(text: string, styles: ReadonlyArray<Range>): Generator<Expression> {
  for (const [from, to] of styles) {
    for (const match of text.slice(from, to).matchAll(CSS_BINDING)) {
      const open = from + match.index + match[0].length - 1;
      const inner = text.slice(open + 1, closingBrace(text, open));
      const code = inner.trim();
      const quoted = /^(?<q>["'])[\s\S]*\k<q>$/.test(code) ? 1 : 0;
      const start = open + 1 + inner.indexOf(code) + quoted;
      yield [start, start + code.length - 2 * quoted];
    }
  }
}

const JSX = /<script\b[^>]*\blang=["'][jt]sx["']/;

/** The parser's file name: Astro's markup is JSX, as is a script in `lang="tsx"`; else TypeScript. */
export const viewName = (path: string, text: string): string =>
  `${path}.${path.endsWith('.astro') || JSX.test(text) ? 'tsx' : 'ts'}`;

/** Whether a Vue file holds what the scan cannot read: a template in Pug, or a kebab-case shorthand. */
const isForeign = (text: string): boolean =>
  FOREIGN.test(text) ||
  // A kebab-case shorthand names a camelCase variable, which no offset holds.
  [...text.matchAll(SHORTHAND)].some(({ groups }) => groups?.['arg']?.includes('-'));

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

/** A template file read as one script, and the template's expressions whose value it uses. */
export interface ScriptView {
  readonly text: string;
  /** Whether an expression did not parse. */
  readonly partial: boolean;
  /** Each expression but a handler's: a load in one is no statement that drops its result. */
  readonly values: Array<Range>;
}

/** A template's expressions outside its blocks, and a Vue style's `v-bind()`s. */
function expressionsOf(
  path: string,
  { text, found }: { text: string; found: ReturnType<typeof blocksOf> },
): Array<Expression> {
  const { blocks } = found;
  const isVue = path.endsWith('.vue');
  // Astro reads a quoted value as text, where Svelte reads `{…}` in it.
  const skipped = path.endsWith('.astro') ? [...blocks, ...found.values] : blocks;
  const markup = isVue ? vueExpressions(text, found) : braceExpressions(text, skipped);
  const binds = path.endsWith('.svelte') ? shorthands(text, { ...found, pattern: BIND }) : [];
  return [
    ...[...markup, ...binds].filter(([start]) => !within(blocks, start)),
    ...(isVue ? cssBindings(text, found.styles) : []),
  ];
}

/**
 * A Vue, Svelte or Astro file as one script, every character at its own offset: the scripts, and
 * the template expressions that parse as `;(expr);`, blanks for the rest. `partial` when one did not.
 */
export function scriptView(path: string, text: string): ScriptView {
  // By UTF-16 unit, as offsets count: a spread would split by code point.
  const view = Array.from({ length: text.length }, (_, i): string =>
    text[i] === '\n' ? '\n' : ' ',
  );
  const copy = (start: number, end: number): void => {
    for (let i = start; i < end; i += 1) {
      view[i] = text[i] ?? ' ';
    }
  };
  const found = blocksOf(path, text);
  for (const [start, end] of found.scripts) {
    copy(start, end);
  }
  const name = viewName(path, text);
  const isVue = path.endsWith('.vue');
  const expressions = expressionsOf(path, { text, found });
  // Written in order, so a `)` the next expression's `;` would overwrite makes `(a)(b)`, which parses.
  const written = new Set<number>();
  const values: Array<Range> = [];
  let partial = found.partial || (isVue && isForeign(text));
  for (const [start, end, handler] of expressions.toSorted(([a], [b]) => a - b)) {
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
  return { text: view.join(''), partial, values };
}
