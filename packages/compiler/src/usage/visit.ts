import { Visitor } from 'oxc-parser';
import type { VisitorObject } from 'oxc-parser';

import type { Node } from './ast.ts';

/**
 * Walks a program, then lets go of `handlers`: `Visitor` keeps what it is given for good, and so
 * each file's program (https://github.com/oxc-project/oxc/issues/25510).
 */
export function visit(program: Node, handlers: VisitorObject): void {
  const held = new Map(Object.entries(handlers) as Array<[string, (node: unknown) => void]>);
  const forwards = [...held.keys()].map((type) => [
    type,
    (node: unknown): void => held.get(type)?.(node),
  ]);
  try {
    const visitor = new Visitor(Object.fromEntries(forwards) as VisitorObject);
    visitor.visit(program as unknown as Parameters<Visitor['visit']>[0]);
  } finally {
    held.clear();
  }
}
