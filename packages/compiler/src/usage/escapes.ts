import { Visitor } from 'oxc-parser';

import { isNode, segmentOf, stringValue, WRAPPERS } from './ast.ts';
import type { Node } from './ast.ts';
import { resolve } from './bindings.ts';
import type { Binding } from './bindings.ts';
import { loaderReach } from './loaders.ts';
import { namespaceOf, namespaceOfPath } from './namespaces.ts';
import { valuesIn } from './values.ts';

interface Scanned {
  /** The file's text, at the program's offsets. */
  readonly text: string;
  readonly imports: ReadonlyMap<string, string>;
  readonly bindings: ReadonlyArray<Binding>;
  /** Names and members the scan read as `t.ns.key` chains. */
  readonly read: ReadonlySet<Node>;
  readonly callees: ReadonlySet<string>;
  /** Loads, promises and hooks' `.t` whose result a name holds. */
  readonly followed: ReadonlySet<Node>;
}

/** What a file may read where the scan cannot follow: namespaces, and folders a loader may reach. */
export interface Escapes {
  readonly namespaces: Set<string>;
  /** As written, relative to the file or root-relative; `''` where the path is unknown. */
  readonly reaches: Array<string>;
}

/** What the walk records: lists a followed load reads, members by their object, and hooks' dependencies. */
interface Seen {
  readonly listed: Set<Node>;
  readonly memberOf: Map<Node, Node>;
  readonly deps: Set<Node>;
  readonly escapes: Escapes;
}

/** Whether a call loads the list it is given: a hook `callees` names, `.load` or `.loaded`. */
function loads(callee: Node, callees: ReadonlySet<string>): boolean {
  if (callee.type === 'Identifier') {
    return callees.has(callee['name'] as string);
  }
  // any other callee has no `property`
  const name = segmentOf(callee)?.name;
  return name === 'load' || name === 'loaded';
}

// A list a component loads: `namespaces={[a]}`, or Vue's `:namespaces="[a]"`.
const LIST_PROP = /\s:?namespaces=["{]\s*$/;
// Router options whose function loads before a route renders.
const ROUTE_LOADERS = new Set(['loader', 'preload']);
const HOOK = /^use[A-Z]/;

/** What `await x`, `void x` and `(x)` hand on unchanged. */
function unwrapped(node: unknown): unknown {
  let current = node;
  while (
    isNode(current) &&
    (current.type === 'AwaitExpression' ||
      (current.type === 'UnaryExpression' && current['operator'] === 'void') ||
      WRAPPERS.has(current.type))
  ) {
    current = current['argument'] ?? current['expression'];
  }
  return current;
}

/** What a function returns: its expression body, or each `return` of its block. */
function returned(fn: unknown): Array<unknown> {
  const body = isNode(fn) && fn.type.endsWith('FunctionExpression') ? fn['body'] : undefined;
  if (!isNode(body) || body.type !== 'BlockStatement') {
    return [body];
  }
  const statements = body['body'] as Array<Node>;
  return statements.filter(({ type }) => type === 'ReturnStatement').map((r) => r['argument']);
}

const keyName = ({ computed, key }: Node): string | undefined =>
  computed || !isNode(key) ? undefined : ((key['name'] as string | undefined) ?? stringValue(key));

/** Names a file imports by name, from any module. */
function namedImports(program: Node): Set<string> {
  const names = new Set<string>();
  for (const statement of program['body'] as Array<Node>) {
    const specifiers = statement.type === 'ImportDeclaration' ? statement['specifiers'] : [];
    for (const specifier of specifiers as Array<Node>) {
      if (specifier.type === 'ImportSpecifier') {
        names.add((specifier['local'] as Node)['name'] as string);
      }
    }
  }
  return names;
}

function walk(program: Node, { text, callees, imports, followed }: Scanned): Seen {
  const escapes: Escapes = { namespaces: new Set(), reaches: [] };
  const seen: Seen = { listed: new Set(), memberOf: new Map(), deps: new Set(), escapes };
  const named = namedImports(program);
  // Loads whose list counts as listed though no name holds the result: dropped, or a route loader's.
  const dropped = new Set<unknown>();
  const calls: Array<[Node, Node]> = [];
  const list = (node: unknown): void => {
    const elements = isNode(node) && node.type === 'ArrayExpression' ? node['elements'] : [];
    for (const element of elements as Array<unknown>) {
      if (isNode(element)) {
        seen.listed.add(element);
      }
    }
  };
  const reexported = (node: Node): void => {
    const name = namespaceOf(node['source']);
    if (name !== undefined) {
      escapes.namespaces.add(name);
    }
  };
  const loader = (node: Node): void => {
    for (const reach of loaderReach(node) ?? []) {
      const name = 'module' in reach ? namespaceOfPath(reach.module) : undefined;
      if ('folder' in reach) {
        escapes.reaches.push(reach.folder);
      } else if (name !== undefined) {
        escapes.namespaces.add(name);
      }
    }
  };
  new Visitor({
    ImportDeclaration(declaration): void {
      const node = declaration as unknown as Node;
      const specifiers = node['specifiers'] as Array<Node>;
      if (specifiers.some((s) => s.type !== 'ImportSpecifier')) {
        reexported(node);
      }
    },
    ExportNamedDeclaration(node): void {
      reexported(node as unknown as Node);
    },
    ExportAllDeclaration(node): void {
      reexported(node as unknown as Node);
    },
    ImportExpression(node): void {
      loader(node as unknown as Node);
    },
    ExpressionStatement(statement): void {
      dropped.add(unwrapped((statement as unknown as Node)['expression']));
    },
    Property(property): void {
      const node = property as unknown as Node;
      const key = keyName(node);
      if (key === 'namespaces') {
        list(node['value']);
      }
      for (const value of ROUTE_LOADERS.has(key ?? '') ? returned(node['value']) : []) {
        dropped.add(unwrapped(value));
      }
    },
    ArrayExpression(expression): void {
      const node = expression as unknown as Node;
      if (LIST_PROP.test(text.slice(Math.max(0, node.start - 64), node.start))) {
        list(node);
      }
    },
    CallExpression(expression): void {
      const call = expression as unknown as Node;
      const callee = call['callee'] as Node;
      const args = call['arguments'] as Array<Node>;
      const [first] = args;
      loader(call);
      const hook = callee.type === 'Identifier' ? callee['name'] : segmentOf(callee)?.name;
      const deps = args.length === 2 ? args[1] : undefined;
      if (HOOK.test(String(hook)) && first?.type.endsWith('FunctionExpression') && deps) {
        for (const id of deps.type === 'ArrayExpression' ? (deps['elements'] as Array<Node>) : []) {
          seen.deps.add(id);
        }
      }
      if (!loads(callee, callees) || first?.type !== 'ArrayExpression') {
        return;
      }
      const elements = (first['elements'] as Array<unknown>).filter((element): element is Node =>
        isNode(element),
      );
      // A namespace imported through an alias names no `namespaces/` module, so any may be it.
      const aliased = elements.some((element) => {
        const name = element['name'] as string;
        return element.type === 'Identifier' && named.has(name) && !imports.has(name);
      });
      if (aliased) {
        escapes.reaches.push('');
      }
      calls.push([call, first]);
    },
    MemberExpression(expression): void {
      const node = expression as unknown as Node;
      seen.memberOf.set(node['object'] as Node, node);
    },
  }).visit(program as unknown as Parameters<Visitor['visit']>[0]);
  for (const [call, args] of calls) {
    if (followed.has(call) || dropped.has(call)) {
      list(args);
    }
  }
  return seen;
}

/** Whether a name holding a hook's result goes anywhere but a followed or read `.t`. */
function hookEscapes(id: Node, { seen, scanned }: { seen: Seen; scanned: Scanned }): boolean {
  const member = seen.memberOf.get(id);
  if (!member) {
    return true;
  }
  const name = segmentOf(member)?.name;
  if (name === 't') {
    return !scanned.read.has(member) && !scanned.followed.has(member);
  }
  // Any other member holds no `t` but `.then`, as Vue's async hook has.
  return name === undefined || name === 'then';
}

/** The namespaces a `t`, a hook's result, or a promise of `t`, passed on whole holds. */
function heldBy(
  binding: Binding | undefined,
  { id, seen, scanned }: { id: Node; seen: Seen; scanned: Scanned },
): ReadonlyArray<string> {
  if (!binding) {
    return [];
  }
  if ('namespaces' in binding) {
    return binding.namespaces;
  }
  if ('promise' in binding) {
    return scanned.followed.has(id) ? [] : binding.promise;
  }
  return 'hook' in binding && hookEscapes(id, { seen, scanned }) ? binding.hook : [];
}

/**
 * What a file may read in ways the scan cannot follow: namespaces imported other than by name,
 * re-exported, listed where no followed load reads the list, or a `t` passed on, and the folders
 * a module path built at run time may reach. Their keys all count as read.
 */
export function escapedNamespaces(program: Node, scanned: Scanned): Escapes {
  const { imports, bindings, read } = scanned;
  const seen = walk(program, scanned);
  const values: Array<Node> = [];
  valuesIn(program, values);
  for (const id of values) {
    const name = id['name'] as string;
    const imported = imports.get(name);
    if (imported !== undefined) {
      if (!seen.listed.has(id)) {
        seen.escapes.namespaces.add(imported);
      }
      continue;
    }
    // A dependency array only compares `t`.
    if (seen.deps.has(id)) {
      continue;
    }
    const binding = read.has(id) ? undefined : resolve(bindings, { name, position: id.start });
    for (const namespace of heldBy(binding, { id, seen, scanned })) {
      seen.escapes.namespaces.add(namespace);
    }
  }
  return seen.escapes;
}
