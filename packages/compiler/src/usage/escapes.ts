import { Visitor } from 'oxc-parser';

import { isNode, segmentOf } from './ast.ts';
import type { Node } from './ast.ts';
import { resolve } from './bindings.ts';
import type { Binding } from './bindings.ts';
import { loaderReach } from './loaders.ts';
import { namespaceOf, namespaceOfPath } from './namespaces.ts';
import { valuesIn } from './values.ts';

interface Scanned {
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
  /** Each namespace, at the offset of its first escape. */
  readonly namespaces: Map<string, number>;
  /** Folders as written, relative to the file or root-relative; `''` where the path is unknown. */
  readonly reaches: Array<Reaching>;
}

/** A folder a loader may load any module below, and the loader's offset. */
export interface Reaching {
  readonly folder: string;
  readonly at: number;
}

/** Keeps a namespace's first escape. */
export function escape(
  namespaces: Map<string, number>,
  { name, at }: { name: string; at: number },
): void {
  if (!namespaces.has(name)) {
    namespaces.set(name, at);
  }
}

/** What the walk records: lists a followed load reads, and members by their object. */
interface Seen {
  readonly listed: Set<Node>;
  readonly memberOf: Map<Node, Node>;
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

function walk(program: Node, { callees, imports, followed }: Scanned): Seen {
  const escapes: Escapes = { namespaces: new Map(), reaches: [] };
  const seen: Seen = { listed: new Set(), memberOf: new Map(), escapes };
  const named = namedImports(program);
  const reexported = (node: Node): void => {
    const name = namespaceOf(node['source']);
    if (name !== undefined) {
      escape(escapes.namespaces, { name, at: node.start });
    }
  };
  const loader = (node: Node): void => {
    for (const reach of loaderReach(node) ?? []) {
      const name = 'module' in reach ? namespaceOfPath(reach.module) : undefined;
      if ('folder' in reach) {
        escapes.reaches.push({ folder: reach.folder, at: node.start });
      } else if (name !== undefined) {
        escape(escapes.namespaces, { name, at: node.start });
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
    CallExpression(expression): void {
      const call = expression as unknown as Node;
      const callee = call['callee'] as Node;
      const [list] = call['arguments'] as Array<Node>;
      loader(call);
      if (!loads(callee, callees) || list?.type !== 'ArrayExpression') {
        return;
      }
      const elements = (list['elements'] as Array<unknown>).filter((element): element is Node =>
        isNode(element),
      );
      // A namespace imported through an alias names no `namespaces/` module, so any may be it.
      const aliased = elements.some((element) => {
        const name = element['name'] as string;
        return element.type === 'Identifier' && named.has(name) && !imports.has(name);
      });
      if (aliased) {
        escapes.reaches.push({ folder: '', at: call.start });
      }
      for (const element of followed.has(call) ? elements : []) {
        seen.listed.add(element);
      }
    },
    MemberExpression(expression): void {
      const node = expression as unknown as Node;
      seen.memberOf.set(node['object'] as Node, node);
    },
  }).visit(program as unknown as Parameters<Visitor['visit']>[0]);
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
 * a module path built at run time may reach. Pruning keeps them whole.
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
        escape(seen.escapes.namespaces, { name: imported, at: id.start });
      }
      continue;
    }
    const binding = read.has(id) ? undefined : resolve(bindings, { name, position: id.start });
    for (const namespace of heldBy(binding, { id, seen, scanned })) {
      escape(seen.escapes.namespaces, { name: namespace, at: id.start });
    }
  }
  return seen.escapes;
}
