import { Visitor } from 'oxc-parser';

import { segmentOf, WRAPPERS } from './ast.ts';
import type { Node } from './ast.ts';

const HOOK = /^use[A-Z]/;

/** What hooks' dependency arrays hold, `[t.a, m]`, past wrappers: a hook only compares them. */
export function hookDeps(program: Node): Set<Node> {
  const deps = new Set<Node>();
  new Visitor({
    CallExpression(expression): void {
      const call = expression as unknown as Node;
      const callee = call['callee'] as Node;
      const [effect, list, ...rest] = call['arguments'] as Array<Node>;
      const hook = callee.type === 'Identifier' ? callee['name'] : segmentOf(callee)?.name;
      if (
        !HOOK.test(String(hook)) ||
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
