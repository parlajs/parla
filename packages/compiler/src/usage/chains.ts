import { memberChain } from './ast.ts';
import type { Chain, Node, Segment } from './ast.ts';
import { resolve } from './bindings.ts';
import type { Binding } from './bindings.ts';
import { ANY, holdsNamespace } from './namespaces.ts';
import { valuesIn } from './values.ts';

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
  /** Read from a `t` that may hold any namespace, so `namespace` may be no namespace at all. */
  readonly any?: true;
}

export type KeyChain = Chain & {
  namespace: string;
  key: ReadonlyArray<Segment>;
  any?: true;
  /** The hook's call its `t` comes from. */
  origin?: Node | undefined;
};

/** `t.ns.…` on a bound `t`, with the key split from its namespace, in each way it may be read. */
export function keyChainsOf(node: Node, bindings: ReadonlyArray<Binding>): Array<KeyChain> {
  const chain = memberChain(node);
  const binding =
    chain && resolve(bindings, { name: chain.root['name'] as string, position: node.start });
  if (!binding || 'promise' in binding) {
    return [];
  }
  if ('namespace' in binding) {
    const { namespace, any, origin } = binding;
    return [{ ...chain, namespace, key: chain.segments, origin, ...(any && { any }) }];
  }
  let { segments } = chain;
  if ('hook' in binding) {
    // A hook's result not destructured: `messages.t.checkout.title()`.
    if (segments[0]?.name !== 't') {
      return [];
    }
    segments = segments.slice(1);
  }
  const namespaces = 'hook' in binding ? binding.hook : binding.namespaces;
  const isAny = namespaces.includes(ANY);
  // Vue's ref, `t.value.checkout.title()`; a `t` of any namespace may hold one named `value`.
  const isRef = segments[0]?.name === 'value' && !namespaces.includes('value');
  const readings = isRef ? [segments.slice(1), ...(isAny ? [segments] : [])] : [segments];
  // `t` is keyed by namespace: `t.checkout.title()`.
  return readings.flatMap(([namespace, ...key]): Array<KeyChain> => {
    if (!namespace || !holdsNamespace(namespaces, namespace.name)) {
      return [];
    }
    const any = isAny && !namespaces.includes(namespace.name);
    const { origin } = binding;
    return [{ ...chain, namespace: namespace.name, key, origin, ...(any && { any }) }];
  });
}

/** A namespace taken out of a load, then passed on: any key may be used. */
export function passedOn(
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
      const { namespace, any } = binding;
      usages.push({ namespace, key: '', prefix: true, range, ...(any && { any }) });
    }
  }
  return usages;
}
