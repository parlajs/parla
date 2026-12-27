import type { Node } from './ast.ts';
import type { Binding } from './bindings.ts';
import { holdsNamespace } from './namespaces.ts';
import { listed } from './sites.ts';
import type { Listed } from './sites.ts';

/**
 * Each hook's call whose `t` a name holds, to the namespaces read from it. A `load` is left out, as
 * a route's loader loads for others.
 */
export type HookReads = Map<Node, Set<string>>;

/** The hooks' calls the bindings come from, and the namespaces they take out of `t`. */
export function hookReadsOf(bindings: ReadonlyArray<Binding>): HookReads {
  const hookReads: HookReads = new Map();
  for (const binding of bindings) {
    if (binding.origin) {
      const reads = hookReads.get(binding.origin) ?? new Set();
      hookReads.set(binding.origin, reads);
      if ('namespace' in binding) {
        reads.add(binding.namespace);
      }
    }
  }
  return hookReads;
}

/** The namespaces each hook lists and its `t` never reads. */
export const unreadOf = (
  hookReads: HookReads,
  imports: ReadonlyMap<string, string>,
): Array<Listed> =>
  [...hookReads].flatMap(([call, reads]) =>
    listed((call['arguments'] as Array<Node>)[0], imports).filter(
      ({ namespace }) => !holdsNamespace([...reads], namespace),
    ),
  );
