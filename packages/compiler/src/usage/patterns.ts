import { isNode } from './ast.ts';
import type { Node } from './ast.ts';
import type { Range } from './view.ts';

const rangeOf = ({ start, end }: Node): Range => [start, end];

const nodes = (value: unknown): Array<Node> =>
  (Array.isArray(value) ? value : [value]).filter((item) => isNode(item));

/**
 * Where a pattern runs code: its defaults and computed keys, as `{ x = t.a.x() }` holds. A default
 * in a default is read with the outer one, and a node no pattern holds is read whole.
 */
export function runsIn(pattern: Node): Array<Range> {
  switch (pattern.type) {
    case 'Identifier':
      return [];
    // Svelte's `let:x={[a = d]}` is written as an expression.
    case 'AssignmentPattern':
    case 'AssignmentExpression':
      return [
        ...nodes(pattern['left']).flatMap((left) => runsIn(left)),
        ...nodes(pattern['right']).map((node) => rangeOf(node)),
      ];
    case 'ObjectPattern':
    case 'ObjectExpression':
      return nodes(pattern['properties']).flatMap((property) => {
        const keys = property['computed']
          ? nodes(property['key']).map((node) => rangeOf(node))
          : [];
        const value = nodes(property['value'] ?? property['argument']);
        return [...keys, ...value.flatMap((node) => runsIn(node))];
      });
    case 'ArrayPattern':
    case 'ArrayExpression':
      return nodes(pattern['elements']).flatMap((element) => runsIn(element));
    case 'RestElement':
    case 'SpreadElement':
      return nodes(pattern['argument']).flatMap((argument) => runsIn(argument));
    default:
      return [rangeOf(pattern)];
  }
}
