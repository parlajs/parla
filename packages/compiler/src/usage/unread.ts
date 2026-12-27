import type { Node } from './ast.ts';
import type { Binding } from './bindings.ts';
import { holdsNamespace } from './namespaces.ts';
import { listed } from './sites.ts';

/** A namespace a hook lists and its `t` never reads, and where the list names it. */
export interface Unread {
  readonly namespace: string;
  readonly range: { readonly start: number; readonly end: number };
}

/** The namespaces the `t` of each hook's call reads. */
export type HookReads = Map<Node, Set<string>>;

export function markRead(
  reads: HookReads,
  { origin, namespaces }: { origin: Node | undefined; namespaces: ReadonlyArray<string> },
): void {
  if (!origin) {
    return;
  }
  const read = reads.get(origin) ?? new Set();
  reads.set(origin, read);
  for (const namespace of namespaces) {
    read.add(namespace);
  }
}

/**
 * The namespaces each hook lists and its `t` never reads. A `load` is left out, as a route's loader
 * loads for others, and so is a hook whose `t` no name holds.
 */
export function unreadOf(
  bindings: ReadonlyArray<Binding>,
  {
    followed,
    hookReads,
    imports,
  }: {
    followed: ReadonlySet<Node>;
    hookReads: HookReads;
    imports: ReadonlyMap<string, string>;
  },
): Array<Unread> {
  const calls = new Set<Node>();
  for (const binding of bindings) {
    const { origin } = binding;
    if (origin && followed.has(origin)) {
      calls.add(origin);
    }
    if ('namespace' in binding) {
      markRead(hookReads, { origin, namespaces: [binding.namespace] });
    }
  }
  return [...calls].flatMap((call) => {
    const reads = [...(hookReads.get(call) ?? [])];
    return listed((call['arguments'] as Array<Node>)[0], imports)
      .filter(({ namespace }) => !holdsNamespace(reads, namespace))
      .map(({ namespace, node: { start, end } }) => ({ namespace, range: { start, end } }));
  });
}
