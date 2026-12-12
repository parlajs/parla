import { parseSync } from 'oxc-parser';

import { braceExpressions, RUNS } from './braces.ts';
import type { Expression } from './braces.ts';

type Range = readonly [start: number, end: number];

const MUSTACHE = /\{\{(?<expr>[\s\S]*?)\}\}/g;
// A value may go unquoted, `:title=t.a.title()`, and `.title` binds a DOM property. An attribute
// may follow a quote with no space, `class="a":title="…"`.
const DIRECTIVE =
  /(?<=[\s"'])(?<name>v-[\w-]+|[:@#.])[^\s=>]*\s*=\s*(?:(?<quote>["'])(?<expr>[\s\S]*?)\k<quote>|(?<bare>[^\s"'=<>`]+))/g;
// A dynamic argument, `:[name]="…"`, is an expression of its own.
const DYNAMIC = /(?<=[\s"'])(?:v-[\w-]+:|[:@#.])\[(?<expr>[^\]\s]*)\]/g;
const LOOP = /^(?<alias>[\s\S]*?)\s+(?:in|of)\s/;
// Vue 3.4's same-name shorthand, `:t` or `v-bind:t`, reads the variable its argument names.
const SHORTHAND = /(?<=[\s"'])(?::|v-bind:)(?<arg>[\w$-]+)(?=[\s/>])(?!\s*=)/g;
// A template in Pug or another language, whose expressions the scan cannot find.
const FOREIGN = /<template\b[^>]*\slang=["'](?!html["'])/;

/** `{{ expr }}`, directive values and dynamic arguments in a Vue template. */
function* vueExpressions(text: string): Generator<Expression> {
  for (const match of text.matchAll(MUSTACHE)) {
    const expr = match.groups?.['expr'] ?? '';
    yield [match.index + 2, match.index + 2 + expr.length];
  }
  for (const match of text.matchAll(DIRECTIVE)) {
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
  for (const match of text.matchAll(DYNAMIC)) {
    const expr = match.groups?.['expr'] ?? '';
    const end = match.index + match[0].length - 1;
    yield [end - expr.length, end];
  }
  for (const match of text.matchAll(SHORTHAND)) {
    const arg = match.groups?.['arg'] ?? '';
    const start = match.index + match[0].length - arg.length;
    yield [start, start + arg.length];
  }
}

// An attribute may hold `>`: `generic="T extends Record<string, number>"`.
const BLOCK =
  /<(?<tag>script|style)(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>(?<body>[\s\S]*?)<\/\k<tag>>|<!--[\s\S]*?-->/g;
const JSX = /<script\b[^>]*\blang=["'][jt]sx["']/;
const FRONTMATTER = /^\uFEFF?\s*---\r?\n(?<body>[\s\S]*?)\r?\n---/;

/** The parser's file name: Astro's markup is JSX, as is a script in `lang="tsx"`; else TypeScript. */
export const viewName = (path: string, text: string): string =>
  `${path}.${path.endsWith('.astro') || JSX.test(text) ? 'tsx' : 'ts'}`;

/** Every script, style and comment block of a file, and the scripts' bodies among them. */
export function blocksOf(
  path: string,
  text: string,
): { blocks: Array<Range>; scripts: Array<Range> } {
  const blocks: Array<Range> = [];
  const scripts: Array<Range> = [];
  const frontmatter = path.endsWith('.astro') ? FRONTMATTER.exec(text) : null;
  for (const match of [...(frontmatter ? [frontmatter] : []), ...text.matchAll(BLOCK)]) {
    const { body = '', tag } = match.groups ?? {};
    const start = match.index + match[0].indexOf(body);
    // Astro's opening tag may hold expressions: `<script define:vars={{ … }}>`.
    const opening = tag !== undefined && path.endsWith('.astro');
    blocks.push(
      opening ? [start, start + body.length] : [match.index, match.index + match[0].length],
    );
    if (match.groups?.['body'] !== undefined && tag !== 'style') {
      scripts.push([start, start + body.length]);
    }
  }
  return { blocks, scripts };
}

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

/**
 * A Vue, Svelte or Astro file as one script, every character at its own offset: the scripts, and
 * the template expressions that parse as `;(expr);`, blanks for the rest. `partial` when one did not.
 */
export function scriptView(path: string, text: string): { text: string; partial: boolean } {
  // By UTF-16 unit, as offsets count: a spread would split by code point.
  const view = Array.from({ length: text.length }, (_, i): string =>
    text[i] === '\n' ? '\n' : ' ',
  );
  const copy = (start: number, end: number): void => {
    for (let i = start; i < end; i += 1) {
      view[i] = text[i] ?? ' ';
    }
  };
  const { blocks, scripts } = blocksOf(path, text);
  for (const [start, end] of scripts) {
    copy(start, end);
  }
  const name = viewName(path, text);
  const isVue = path.endsWith('.vue');
  const expressions = isVue ? vueExpressions(text) : braceExpressions(text, blocks);
  // Written in order, so a `)` the next expression's `;` would overwrite makes `(a)(b)`, which parses.
  const written = new Set<number>();
  let partial = isVue && isForeign(text);
  for (const [start, end, handler] of [...expressions].toSorted(([a], [b]) => a - b)) {
    const inBlock = blocks.some(([from, to]) => from <= start && start < to);
    if (inBlock || /^\s*$/.test(text.slice(start, end))) {
      continue;
    }
    // Parenthesised: `{ on: x }` alone would be a block.
    const wrap = wrapping(name, { code: text.slice(start, end), handler });
    if (wrap === undefined) {
      partial = true;
      continue;
    }
    copy(start, end);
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
  return { text: view.join(''), partial };
}
