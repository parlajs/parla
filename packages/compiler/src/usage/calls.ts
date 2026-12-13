import { Visitor } from 'oxc-parser';

import { calleeName, isNode, keyName, stringValue, WRAPPERS } from './ast.ts';
import type { Node } from './ast.ts';
import { isForeign } from './foreign.ts';

/** How a file's calls load: hooks by their local names, and receivers that hold no Parla instance. */
export interface Calls {
  /** `callees`, and the names a file imports one as. */
  readonly hooks: ReadonlySet<string>;
  /** Whether a name is imported from a package that holds no Parla instance: `yaml.load(text)`. */
  readonly foreign: (name: string) => boolean;
  /** Names a method is taken out as, `const { load } = parla`, to the method. */
  readonly methods: ReadonlyMap<string, 'load' | 'loaded'>;
}

/** The hooks and foreign names of a file, at `file`'s path. */
export function callsOf(
  program: Node,
  { callees, file }: { callees: ReadonlySet<string>; file: string },
): Calls {
  const hooks = new Set(callees);
  // Local names to the module they come from, resolved only for a `.load` on one.
  const sources = new Map<string, string>();
  for (const statement of program['body'] as Array<Node>) {
    const source = statement.type === 'ImportDeclaration' ? stringValue(statement['source']) : '';
    for (const specifier of source ? (statement['specifiers'] as Array<Node>) : []) {
      const local = (specifier['local'] as Node)['name'] as string;
      const { imported } = specifier;
      const name = isNode(imported) ? (stringValue(imported) ?? imported['name']) : undefined;
      if (callees.has(name as string)) {
        hooks.add(local);
      } else {
        sources.set(local, source as string);
      }
    }
  }
  const foreign = (name: string): boolean => {
    const source = sources.get(name);
    return source !== undefined && isForeign(source, file);
  };
  const methods = new Map<string, 'load' | 'loaded'>();
  new Visitor({
    ObjectPattern(pattern): void {
      for (const property of (pattern as unknown as Node)['properties'] as Array<Node>) {
        const name = property.type === 'Property' ? keyName(property) : undefined;
        const { value } = property;
        if (
          (name === 'load' || name === 'loaded') &&
          isNode(value) &&
          value.type === 'Identifier'
        ) {
          methods.set(value['name'] as string, name);
        }
      }
    },
  }).visit(program as unknown as Parameters<Visitor['visit']>[0]);
  return { hooks, foreign, methods };
}

/** What a call loads through: a hook, `.load` or `.loaded`; `applied` past `.call` or `.apply`. */
export type Loader = 'hook' | 'load' | 'loaded' | 'applied';

/** What a callee calls past `(f)`, `f!` and `f.bind(…)`. */
function bare(callee: Node): Node {
  let current = callee;
  for (;;) {
    const inner = current['callee'];
    const isBind =
      isNode(inner) && inner.type === 'MemberExpression' && calleeName(inner) === 'bind';
    if (WRAPPERS.has(current.type)) {
      current = current['expression'] as Node;
    } else if (current.type === 'CallExpression' && isBind) {
      current = inner['object'] as Node;
    } else {
      return current;
    }
  }
}

/** The name or expression a member chain starts from: `a` in `a.b.load`. */
function rootOf(node: Node): Node {
  let current = node;
  while (current.type === 'MemberExpression' || WRAPPERS.has(current.type)) {
    current = (current['object'] ?? current['expression']) as Node;
  }
  return current;
}

/** How a callee loads, if it may: one whose receiver holds no Parla instance does not. */
function loaderOfCallee(callee: Node, calls: Calls): Loader | undefined {
  const name = calleeName(callee);
  if (name !== undefined && calls.hooks.has(name)) {
    return 'hook';
  }
  if (callee.type === 'Identifier') {
    return calls.methods.get(name as string);
  }
  if (name !== 'load' && name !== 'loaded') {
    return undefined;
  }
  const root = rootOf(callee['object'] as Node);
  const foreign = root.type === 'Identifier' && calls.foreign(root['name'] as string);
  return foreign || root.type === 'NewExpression' ? undefined : name;
}

/** How a call loads the list it is given, if it may. */
export function loaderOf(call: Node, calls: Calls): Loader | undefined {
  const callee = bare(call['callee'] as Node);
  const name = callee.type === 'MemberExpression' ? calleeName(callee) : undefined;
  if (name === 'call' || name === 'apply') {
    // The list follows `this`, or is in an array: unfollowed.
    return loaderOfCallee(bare(callee['object'] as Node), calls) && 'applied';
  }
  return loaderOfCallee(callee, calls);
}
