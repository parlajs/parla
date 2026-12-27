import { isNode } from './ast.ts';
import type { Node } from './ast.ts';
import type { Binding } from './bindings.ts';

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
  if (origin) {
    reads.set(origin, new Set([...(reads.get(origin) ?? []), ...namespaces]));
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
    const [list] = call['arguments'] as Array<Node>;
    const elements = list?.type === 'ArrayExpression' ? (list['elements'] as Array<unknown>) : [];
    const listed = elements.map((element) => {
      const namespace = isNode(element) ? imports.get(element['name'] as string) : undefined;
      return isNode(element) && namespace !== undefined
        ? { namespace, range: { start: element.start, end: element.end } }
        : undefined;
    });
    // `[a, ...rest]`: what `t` holds is unknown, and so is what reads it.
    return listed.every((item) => item !== undefined)
      ? listed.filter(({ namespace }) => !hookReads.get(call)?.has(namespace))
      : [];
  });
}
