import { Visitor } from 'oxc-parser';
import type { VisitorObject } from 'oxc-parser';

import type { Node } from './ast.ts';

type Handlers = Partial<Record<keyof VisitorObject, (node: Node) => void>>;

/** Walks a program through forwards, as `Visitor` never frees what it is given: oxc-project/oxc#25510. */
export function visit(program: Node, handlers: Handlers): void {
  let held = handlers;
  const forwards = Object.keys(handlers).map((type) => [
    type,
    (node: Node): void => held[type as keyof VisitorObject]?.(node),
  ]);
  try {
    new Visitor(Object.fromEntries(forwards) as VisitorObject).visit(program as never);
  } finally {
    held = {};
  }
}
