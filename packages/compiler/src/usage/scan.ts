import { parseSync, Visitor } from 'oxc-parser';
import type { Program } from 'oxc-parser';

import { isNode, keyOf, memberChain, staticKeys } from './ast.ts';
import type { Chain, Node, Segment } from './ast.ts';
import { collectBindings, resolve } from './bindings.ts';
import type { Binding } from './bindings.ts';
import type { Range as TemplateRange } from './braces.ts';
import { hookDeps } from './deps.ts';
import { escapedNamespaces } from './escapes.ts';
import { holdsNamespace, namespaceImports, unreadEscapes } from './namespaces.ts';
import { sitesOf } from './sites.ts';
import type { Sites } from './sites.ts';
import { scriptView, viewName } from './templates.ts';
import { valuesIn } from './values.ts';

export { frozenReads } from './frozen.ts';
export { reachesNamespaces } from './reach.ts';
export type { Sites } from './sites.ts';

export interface Range {
  readonly start: number;
  readonly end: number;
}

/** A key a file reads from `t`, or with `prefix`, any key under it. */
export interface KeyUsage {
  readonly namespace: string;
  /** Dotted; with `prefix`, the group whose keys may all be read, `''` for the whole namespace. */
  readonly key: string;
  readonly prefix: boolean;
  /** The key's own range, or with `prefix`, the expression's. */
  readonly range: Range;
  /** A call: its range, and the keys it passes, undefined when they are not static. */
  readonly call?: { readonly range: Range; readonly params: ReadonlyArray<string> | undefined };
}

/** Files `scanUsages` reads. */
export const USAGE_EXTENSIONS = [
  'js',
  'jsx',
  'mjs',
  'ts',
  'tsx',
  'mts',
  'vue',
  'svelte',
  'astro',
] as const;

/** Hooks that take a list of namespaces and return `{ t }`. */
export const CALLEES: ReadonlySet<string> = new Set(['useParla']);

/** The keys a call passes: none without an argument, unknown when they are not static. */
const paramKeys = (params: Node | undefined): Array<string> | undefined =>
  params ? staticKeys(params) : [];

// Offsets in the view are the file's, so usages point into the template itself.
const TEMPLATE = /\.(?:vue|svelte|astro)$/;

type KeyChain = Chain & { namespace: string; key: ReadonlyArray<Segment> };

/** `t.ns.…` on a bound `t`, with the key split from its namespace. */
function keyChainOf(node: Node, bindings: ReadonlyArray<Binding>): KeyChain | undefined {
  const chain = memberChain(node);
  const binding =
    chain && resolve(bindings, { name: chain.root['name'] as string, position: node.start });
  if (!binding) {
    return undefined;
  }
  if ('namespace' in binding) {
    return { ...chain, namespace: binding.namespace, key: chain.segments };
  }
  if ('promise' in binding) {
    return undefined;
  }
  let { segments } = chain;
  if ('hook' in binding) {
    // A hook's result not destructured: `messages.t.checkout.title()`.
    if (segments[0]?.name !== 't') {
      return undefined;
    }
    segments = segments.slice(1);
  }
  const namespaces = 'hook' in binding ? binding.hook : binding.namespaces;
  // Vue's ref: `t.value.checkout.title()`.
  if (segments[0]?.name === 'value' && !namespaces.includes('value')) {
    segments = segments.slice(1);
  }
  // `t` is keyed by namespace: `t.checkout.title()`.
  const [namespace, ...key] = segments;
  return namespace && holdsNamespace(namespaces, namespace.name)
    ? { ...chain, namespace: namespace.name, key }
    : undefined;
}

/** A namespace taken out of a load, then passed on: any key may be used. */
function passedOn(
  root: Node,
  { bindings, read }: { bindings: ReadonlyArray<Binding>; read: ReadonlySet<Node> },
): Array<KeyUsage> {
  const usages: Array<KeyUsage> = [];
  const values: Array<Node> = [];
  if (bindings.some((binding) => 'namespace' in binding)) {
    valuesIn(root, values);
  }
  for (const node of values) {
    const binding = read.has(node)
      ? undefined
      : resolve(bindings, { name: node['name'] as string, position: node.start });
    if (binding && 'namespace' in binding) {
      const range = { start: node.start, end: node.end };
      usages.push({ namespace: binding.namespace, key: '', prefix: true, range });
    }
  }
  return usages;
}

// JSX is common in `.js`, which oxc reads as plain JavaScript.
const JS = /\.[cm]?js$/;

/** A file's program, whether parts of it could not be parsed, and its template's value expressions. */
function parse({ path, text }: { readonly path: string; readonly text: string }): {
  program: Program;
  partial: boolean;
  values: ReadonlyArray<TemplateRange>;
} {
  if (TEMPLATE.test(path)) {
    const view = scriptView(path, text);
    const parsed = parseSync(viewName(path, text), view.text);
    const partial = view.partial || parsed.errors.length > 0;
    return { program: parsed.program, partial, values: view.values };
  }
  const parsed = parseSync(path, text, JS.test(path) ? { lang: 'jsx' } : {});
  return { program: parsed.program, partial: parsed.errors.length > 0, values: [] };
}

/** What a file reads: its keys, and the namespaces it may read in ways the scan cannot follow. */
export interface Scan {
  readonly usages: ReadonlyArray<KeyUsage>;
  readonly escaped: ReadonlySet<string>;
  /** Folders a module path built at run time may load from, as written; `''` for anywhere. */
  readonly reaches: ReadonlyArray<string>;
  /** What the file loads, and what its Vue or Svelte `useParla` reads. */
  readonly sites: Sites;
  /** Nested too deeply to scan: read as a file the parser cannot read. */
  readonly unscanned?: true;
}

// A name declared below where it is read takes another pass; nesting deeper than this is unfollowed.
const PASSES = 8;

/** Every binding, past names declared below their use, and the results they follow. */
function bindingsOf(
  root: Node,
  context: { callees: ReadonlySet<string>; imports: ReadonlyMap<string, string> },
): { bindings: Array<Binding>; followed: Set<Node> } {
  let known: Array<Binding> = [];
  for (let pass = 0; ; pass += 1) {
    const out: Array<Binding> = [];
    const followed = new Set<Node>();
    collectBindings(root, { scope: root, ...context, known, out, followed });
    if (out.length === known.length || pass === PASSES) {
      return { bindings: out, followed };
    }
    known = out;
  }
}

/** `scanUsages`, which a file nested past the stack's depth throws from. */
function scanProgram(
  file: { readonly path: string; readonly text: string },
  callees: ReadonlySet<string>,
): Scan {
  const { program, partial, values } = parse(file);
  const root = program as unknown as Node;
  const imports = namespaceImports(root);
  const { bindings, followed } = bindingsOf(root, { callees, imports });
  const usages: Array<KeyUsage> = [];
  // A chain is read whole, from its outermost member.
  const read = new Set<Node>();

  const keyChain = (node: Node): KeyChain | undefined => keyChainOf(node, bindings);
  const markRead = ({ root: name, members }: Chain): void => {
    read.add(name);
    for (const member of members) {
      read.add(member);
    }
  };
  // A hook only compares its dependencies, so `[t.a, m]` reads no key and passes nothing on.
  for (const dep of hookDeps(root)) {
    const chain = memberChain(dep);
    if (chain) {
      markRead(chain);
    } else if (dep.type === 'Identifier') {
      read.add(dep);
    }
  }

  new Visitor({
    CallExpression(expression): void {
      const call = expression as unknown as Node;
      const { callee } = call;
      const chain = isNode(callee) ? keyChain(callee) : undefined;
      const [first] = chain?.key ?? [];
      const last = chain?.key.at(-1);
      if (!chain?.isStatic || !first || !last) {
        return;
      }
      markRead(chain);
      const [params] = call['arguments'] as Array<Node>;
      usages.push({
        namespace: chain.namespace,
        key: keyOf(chain.key),
        prefix: false,
        range: { start: first.start, end: last.end },
        call: { range: { start: call.start, end: call.end }, params: paramKeys(params) },
      });
    },
    // Not called: a group, a message passed on, or a key chosen at run time.
    MemberExpression(expression): void {
      const node = expression as unknown as Node;
      const chain = read.has(node) ? undefined : keyChain(node);
      if (!chain) {
        return;
      }
      markRead(chain);
      const { namespace, key, isStatic } = chain;
      const raw = keyOf(key);
      const [first] = key;
      const last = key.at(-1);
      if (isStatic && first && last) {
        usages.push({
          namespace,
          key: raw,
          prefix: false,
          range: { start: first.start, end: last.end },
        });
      }
      usages.push({
        namespace,
        key: raw,
        prefix: true,
        range: { start: node.start, end: node.end },
      });
    },
  }).visit(program);

  const { namespaces: escaped, reaches } = escapedNamespaces(root, {
    text: file.text,
    imports,
    bindings,
    read,
    callees,
    followed,
    values,
  });
  // What the parser skipped may read any namespace the file names, or load any.
  const unread = partial ? unreadEscapes(file.text, callees) : undefined;
  for (const name of unread?.escaped ?? []) {
    escaped.add(name);
  }
  reaches.push(...(unread?.reaches ?? []));
  return {
    usages: [...usages, ...passedOn(root, { bindings, read })],
    escaped,
    reaches,
    sites: sitesOf(root, { text: file.text, imports }),
  };
}

/** Every `t.ns.key` a file reads, through the hooks `callees` names or `parla.load`. */
export function scanUsages(
  file: { readonly path: string; readonly text: string },
  callees: ReadonlySet<string> = CALLEES,
): Scan {
  try {
    return scanProgram(file, callees);
  } catch (error) {
    // The stack's end, past a few thousand nested terms.
    if (!(error instanceof RangeError)) {
      throw error;
    }
    const { escaped, reaches } = unreadEscapes(file.text, callees);
    return { usages: [], escaped, reaches, sites: { loads: [], reads: [] }, unscanned: true };
  }
}
