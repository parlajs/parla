import { parseSync, Visitor } from 'oxc-parser';

import type { Node } from './ast.ts';
import type { Range } from './braces.ts';

/**
 * The code a declaring block's head runs, `{#snippet row(x = d)}` or `{@const x: T = v}`, read as
 * the declaration it is: types stay out. The head whole when it does not parse.
 */
export function headParts(
  text: string,
  { range: [start, end], snippet }: { range: Range; snippet: boolean },
): Array<Range> {
  const prefix = snippet ? 'function ' : 'const ';
  const code = `${prefix}${text.slice(start, end)}${snippet ? '{}' : ';'}`;
  const { program, errors } = parseSync('head.ts', code);
  if (errors.length > 0) {
    return [[start, end]];
  }
  const runs: Array<Node> = [];
  const visitor = new Visitor({
    AssignmentPattern: (node): void => {
      runs.push(node.right as unknown as Node);
    },
    VariableDeclarator: (node): void => {
      runs.push(...(node.init ? [node.init as unknown as Node] : []));
    },
    Property: (node): void => {
      runs.push(...(node.computed ? [node.key as unknown as Node] : []));
    },
  });
  visitor.visit(program);
  const offset = start - prefix.length;
  const ranges = runs.map(({ start: from, end: to }): Range => [from + offset, to + offset]);
  // An inner one, a default in a default, is read with the outer.
  return ranges.filter(
    ([from, to]) => !ranges.some(([f, t]) => f <= from && to <= t && t - f > to - from),
  );
}
