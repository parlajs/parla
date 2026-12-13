import { Visitor } from 'oxc-parser';

import { calleeName, WRAPPERS } from './ast.ts';
import type { Node } from './ast.ts';

// React's hooks that only compare the array at this argument: `useReducer` reads its own.
const DEPENDENCIES: ReadonlyMap<string, number> = new Map([
  ['useEffect', 1],
  ['useLayoutEffect', 1],
  ['useInsertionEffect', 1],
  ['useMemo', 1],
  ['useCallback', 1],
  ['useImperativeHandle', 2],
]);

/** What hooks' dependency arrays hold, `[t.a, m]`, past wrappers: a hook only compares them. */
export function hookDeps(program: Node): Set<Node> {
  const deps = new Set<Node>();
  new Visitor({
    CallExpression(expression): void {
      const call = expression as unknown as Node;
      const at = DEPENDENCIES.get(calleeName(call['callee'] as Node) ?? '');
      const args = call['arguments'] as Array<Node>;
      const [effect, list, ...rest] = at === undefined ? [] : args.slice(at - 1);
      if (
        !effect?.type.endsWith('FunctionExpression') ||
        list?.type !== 'ArrayExpression' ||
        rest.length > 0
      ) {
        return;
      }
      for (const element of list['elements'] as Array<Node | null>) {
        let current = element;
        while (current && WRAPPERS.has(current.type)) {
          current = current['expression'] as Node;
        }
        if (current) {
          deps.add(current);
        }
      }
    },
  }).visit(program as unknown as Parameters<Visitor['visit']>[0]);
  return deps;
}
