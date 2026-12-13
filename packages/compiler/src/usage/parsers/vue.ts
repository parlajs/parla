import { parseSync } from 'oxc-parser';

import type { Node } from '../ast.ts';
import { runsIn } from '../patterns.ts';
import type { Expression, Range, TemplateParts } from '../view.ts';

import { importPeer } from './peer.ts';

// What the scan reads of `vue/compiler-sfc`; its own types are left out of the build's.
interface Loc {
  readonly start: { readonly offset: number };
  readonly end: { readonly offset: number };
}

interface Simple {
  readonly content: string;
  readonly isStatic: boolean;
  readonly loc: Loc;
}

interface VueNode {
  readonly type: number;
  readonly children?: ReadonlyArray<VueNode>;
  readonly props?: ReadonlyArray<VueNode>;
  /** An interpolation's expression. */
  readonly content?: Simple;
  /** A directive's. */
  readonly name?: string;
  readonly arg?: Simple;
  readonly exp?: Simple;
  readonly forParseResult?: Readonly<
    Record<'source' | 'value' | 'key' | 'index', Simple | undefined>
  >;
}

interface Block {
  readonly content: string;
  readonly loc: Loc;
  readonly lang?: string;
  readonly src?: string;
  readonly ast?: VueNode;
}

interface SfcCompiler {
  readonly parse: (text: string) => {
    readonly descriptor: {
      readonly template: Block | null;
      readonly script: Block | null;
      readonly scriptSetup: Block | null;
      readonly styles: ReadonlyArray<Block>;
      readonly cssVars: ReadonlyArray<string>;
    };
    readonly errors: ReadonlyArray<unknown>;
  };
}

const INTERPOLATION = 5;
const DIRECTIVE = 7;

const rangeOf = ({ loc }: Simple): Range => [loc.start.offset, loc.end.offset];

/** Where a slot's props or a loop's alias, a pattern, runs code; undefined when it does not parse. */
function patternRuns(pattern: Simple): Array<Range> | undefined {
  const { program, errors } = parseSync('pattern.ts', `(${pattern.content}) => 0`);
  const [statement] = program.body as unknown as Array<Node>;
  const arrow = statement?.['expression'] as Node | undefined;
  if (errors.length > 0 || arrow?.type !== 'ArrowFunctionExpression') {
    return undefined;
  }
  const offset = pattern.loc.start.offset - 1;
  return (arrow['params'] as Array<Node>)
    .flatMap((param) => runsIn(param))
    .map(([start, end]): Range => [start + offset, end + offset]);
}

/** What one directive reads, or undefined where the scan cannot place it. */
function directiveParts(directive: VueNode, text: string): Array<Expression> | undefined {
  const { name, arg, exp } = directive;
  const parts: Array<Expression> = [];
  if (arg && !arg.isStatic) {
    // `:[key]`, whose brackets the argument's offsets hold.
    const start = text.indexOf(arg.content, arg.loc.start.offset);
    parts.push([start, start + arg.content.length]);
  }
  if (name === 'for') {
    const { source, ...aliases } = directive.forParseResult ?? {};
    const patterns = Object.values(aliases).flatMap((alias) => (alias ? [alias] : []));
    const runs = patterns.map((alias) => patternRuns(alias));
    return source && runs.every((run) => run !== undefined)
      ? [...parts, rangeOf(source), ...runs.flat()]
      : undefined;
  }
  if (name === 'slot' && exp) {
    const runs = patternRuns(exp);
    return runs && [...parts, ...runs];
  }
  if (name === 'bind' && !exp && arg?.isStatic) {
    // The same-name shorthand, `:t`, reads the variable its argument names: a camelCase one for `:my-t`.
    return arg.content.includes('-') ? undefined : [...parts, rangeOf(arg)];
  }
  return exp ? [...parts, [...rangeOf(exp), name === 'on']] : parts;
}

/** A template's expressions; `partial` when one cannot be placed. */
function templateParts(
  root: VueNode,
  text: string,
): { expressions: Array<Expression>; partial: boolean } {
  const expressions: Array<Expression> = [];
  let partial = false;
  const visit = (node: VueNode): void => {
    if (node.type === INTERPOLATION && node.content) {
      expressions.push(rangeOf(node.content));
    }
    for (const prop of node.props ?? []) {
      const parts = prop.type === DIRECTIVE ? directiveParts(prop, text) : [];
      partial ||= parts === undefined;
      expressions.push(...(parts ?? []));
    }
    for (const child of node.children ?? []) {
      visit(child);
    }
  };
  visit(root);
  return { expressions, partial };
}

/** Each style's `v-bind(expr)`, by the expressions Vue found; undefined when one cannot be placed. */
function cssBindings(
  styles: ReadonlyArray<Block>,
  cssVars: ReadonlyArray<string>,
): Array<Expression> | undefined {
  const found: Array<Expression> = [];
  for (const variable of cssVars) {
    const escaped = variable.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
    const pattern = new RegExp(String.raw`v-bind\s*\(\s*(?<q>['"]?)${escaped}\k<q>\s*\)`);
    const [start] = styles.flatMap(({ content, loc }) => {
      const match = pattern.exec(content);
      return match ? [loc.start.offset + match.index + match[0].lastIndexOf(variable)] : [];
    });
    if (start === undefined) {
      return undefined;
    }
    found.push([start, start + variable.length]);
  }
  return found;
}

const JSX = new Set(['jsx', 'tsx']);

/** A Vue file's scripts and template expressions, read by Vue's own parser. */
export async function vueParser(): Promise<(text: string) => TemplateParts> {
  const { parse } = (await importPeer('vue/compiler-sfc')) as SfcCompiler;
  return (text) => {
    const { descriptor, errors } = parse(text);
    const { template, styles, cssVars } = descriptor;
    const scripts = [descriptor.script, descriptor.scriptSetup].flatMap((script) =>
      script ? [[script.loc.start.offset, script.loc.end.offset] as const] : [],
    );
    // In Pug or another file, its expressions are out of reach.
    const foreign = Boolean(template && ((template.lang ?? 'html') !== 'html' || template.src));
    const markup =
      template?.ast && !foreign
        ? templateParts(template.ast, text)
        : { expressions: [], partial: foreign };
    const css = cssBindings(styles, cssVars);
    return {
      scripts,
      expressions: [...markup.expressions, ...(css ?? [])],
      partial: errors.length > 0 || markup.partial || css === undefined,
      jsx: [descriptor.script, descriptor.scriptSetup].some((script) =>
        JSX.has(script?.lang ?? ''),
      ),
    };
  };
}
