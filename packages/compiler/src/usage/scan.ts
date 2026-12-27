import { parseSync, Visitor } from 'oxc-parser';
import type { Program } from 'oxc-parser';

import { isNode, keyOf, memberChain, staticKeys } from './ast.ts';
import type { Chain, Node } from './ast.ts';
import { collectBindings } from './bindings.ts';
import type { Binding } from './bindings.ts';
import { callsOf } from './calls.ts';
import type { Calls } from './calls.ts';
import { keyChainsOf, passedOn } from './chains.ts';
import type { KeyChain, KeyUsage } from './chains.ts';
import { hookDeps } from './deps.ts';
import { tooDeep } from './depth.ts';
import { escapedNamespaces } from './escapes.ts';
import {
  mentionedNamespaces,
  mentionsLoader,
  namespaceImports,
  unreadEscapes,
} from './namespaces.ts';
import type { Framework } from './parsers/missing.ts';
import { sitesOf } from './sites.ts';
import type { Sites } from './sites.ts';
import { frameworkOf, templateView } from './template.ts';
import { markRead as markHookRead, unreadOf } from './unread.ts';
import type { HookReads, Unread } from './unread.ts';
import type { Range as TemplateRange, ScriptView } from './view.ts';

export { frozenReads } from './frozen.ts';
export { reachesNamespaces } from './reach.ts';
export type { KeyUsage, Range } from './chains.ts';
export type { Sites } from './sites.ts';
export type { Unread } from './unread.ts';
export { missingParser } from './parsers/missing.ts';
export type { Framework } from './parsers/missing.ts';

/** Files `scanUsages` parses; any other's text is read for the namespaces it names. */
export const USAGE_EXTENSIONS = [
  'js',
  'jsx',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'mts',
  'cts',
  'vue',
  'svelte',
  'astro',
] as const;

const PARSED = new RegExp(String.raw`\.(?:${USAGE_EXTENSIONS.join('|')})$`);

/** Hooks that take a list of namespaces and return `{ t }`. */
export const CALLEES: ReadonlySet<string> = new Set(['useParla']);

/** The keys a call passes: none without an argument, unknown when they are not static. */
const paramKeys = (params: Node | undefined): Array<string> | undefined =>
  params ? staticKeys(params) : [];

// JSX is common in `.js`, which oxc reads as plain JavaScript.
const JS = /\.[cm]?js$/;

/**
 * A file's program, whether parts of it could not be parsed, and its template's value expressions.
 * A template is read through its view, whose offsets are the file's.
 */
function parse(
  { path, text }: { readonly path: string; readonly text: string },
  view: ScriptView | undefined,
): {
  program: Program;
  partial: boolean;
  values: ReadonlyArray<TemplateRange>;
} {
  if (view) {
    const parsed = parseSync(view.name, view.text);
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
  /** The namespaces a hook lists and its `t` never reads. */
  readonly unread: ReadonlyArray<Unread>;
  /** Nested too deeply to scan: read as a file the parser cannot read. */
  readonly unscanned?: true;
  /** A template whose framework's compiler is not installed: read as a file the parser cannot read. */
  readonly missing?: Framework;
}

// A name declared below where it is read takes another pass; nesting deeper than this is unfollowed.
const PASSES = 8;

/** Every binding, past names declared below their use, and the results they follow. */
function bindingsOf(
  root: Node,
  context: { calls: Calls; imports: ReadonlyMap<string, string> },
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
  { callees, view }: { callees: ReadonlySet<string>; view: ScriptView | undefined },
): Scan {
  const { program, partial, values } = parse(file, view);
  const root = program as unknown as Node;
  const imports = namespaceImports(root);
  const calls = callsOf(root, { callees, file: file.path });
  const { bindings, followed } = bindingsOf(root, { calls, imports });
  const usages: Array<KeyUsage> = [];
  // A chain is read whole, from its outermost member.
  const read = new Set<Node>();

  const hookReads: HookReads = new Map();
  const keyChains = (node: Node): Array<KeyChain> => {
    const chains = keyChainsOf(node, bindings);
    for (const { origin, namespace } of chains) {
      markHookRead(hookReads, { origin, namespaces: [namespace] });
    }
    return chains;
  };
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
      for (const chain of isNode(callee) ? keyChains(callee) : []) {
        const [first] = chain.key;
        const last = chain.key.at(-1);
        if (chain.isStatic && first && last) {
          markRead(chain);
          const [params] = call['arguments'] as Array<Node>;
          usages.push({
            namespace: chain.namespace,
            key: keyOf(chain.key),
            prefix: false,
            range: { start: first.start, end: last.end },
            call: { range: { start: call.start, end: call.end }, params: paramKeys(params) },
            ...(chain.any && { any: chain.any }),
          });
        }
      }
    },
    // Not called: a group, a message passed on, or a key chosen at run time.
    MemberExpression(expression): void {
      const node = expression as unknown as Node;
      for (const chain of read.has(node) ? [] : keyChains(node)) {
        markRead(chain);
        const { namespace, key, isStatic } = chain;
        const raw = keyOf(key);
        const [first] = key;
        const last = key.at(-1);
        const any = chain.any && { any: chain.any };
        if (isStatic && first && last) {
          const range = { start: first.start, end: last.end };
          usages.push({ namespace, key: raw, prefix: false, range, ...any });
        }
        const range = { start: node.start, end: node.end };
        usages.push({ namespace, key: raw, prefix: true, range, ...any });
      }
    },
  }).visit(program);

  const { namespaces: escaped, reaches } = escapedNamespaces(root, {
    text: file.text,
    imports,
    bindings,
    read,
    calls,
    followed,
    hookReads,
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
    // What the parser skipped may read them.
    unread: partial ? [] : unreadOf(bindings, { followed, hookReads, imports }),
  };
}

/** What a file the scan does not parse, or cannot, may read: the namespaces it names. */
function unparsed(text: string, callees: ReadonlySet<string> | undefined): Scan {
  const nothing = { usages: [], sites: { loads: [], reads: [] }, unread: [] };
  if (callees) {
    return { ...nothing, ...unreadEscapes(text, callees) };
  }
  // `.mdx` say, which may name a namespace's module, or load any.
  const reaches = mentionsLoader(text) ? [''] : [];
  return { ...nothing, escaped: new Set(mentionedNamespaces(text)), reaches };
}

/** Every `t.ns.key` a file reads, through the hooks `callees` names or `parla.load`. */
export async function scanUsages(
  file: { readonly path: string; readonly text: string },
  callees: ReadonlySet<string> = CALLEES,
): Promise<Scan> {
  if (!PARSED.test(file.path)) {
    return unparsed(file.text, undefined);
  }
  const framework = frameworkOf(file.path);
  // Nested past the parser's stack, which crashes the process, as Astro's would.
  if (tooDeep(file.text, framework === 'astro')) {
    return { ...unparsed(file.text, callees), unscanned: true };
  }
  try {
    const view = framework ? await templateView(file, framework) : undefined;
    if (view && 'missing' in view) {
      return { ...unparsed(file.text, callees), missing: view.missing };
    }
    return scanProgram(file, { callees, view });
  } catch (error) {
    // The stack's end, past a few thousand nested terms.
    if (!(error instanceof RangeError)) {
      throw error;
    }
    return { ...unparsed(file.text, callees), unscanned: true };
  }
}
