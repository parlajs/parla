import { Visitor } from 'oxc-parser';

import { isNode, keyName, segmentOf, WRAPPERS } from './ast.ts';
import type { Node } from './ast.ts';
import { FUNCTIONS, resolve } from './bindings.ts';
import type { Binding } from './bindings.ts';
import { loaderOf } from './calls.ts';
import type { Calls } from './calls.ts';
import { discards, drops, passesOnList, treeOf } from './lists.ts';
import type { Tree } from './lists.ts';
import { loaderReach } from './loaders.ts';
import { ANY, listOf, namespaceOf, namespaceOfPath } from './namespaces.ts';
import { markRead } from './unread.ts';
import type { HookReads } from './unread.ts';
import { valuesIn } from './values.ts';
import type { Range } from './view.ts';

interface Scanned {
  /** The file's text, at the program's offsets. */
  readonly text: string;
  readonly imports: ReadonlyMap<string, string>;
  readonly bindings: ReadonlyArray<Binding>;
  /** Names and members the scan read as `t.ns.key` chains. */
  readonly read: ReadonlySet<Node>;
  readonly calls: Calls;
  /** Loads, promises and hooks' `.t` whose result a name holds. */
  readonly followed: ReadonlySet<Node>;
  /** What each hook's `t` reads: one passed on may read all it holds. */
  readonly hookReads: HookReads;
  /** A template's value expressions. */
  readonly values: ReadonlyArray<Range>;
}

/** What a file may read where the scan cannot follow: namespaces, and folders a loader may reach. */
export interface Escapes {
  readonly namespaces: Set<string>;
  /** As written, relative to the file or root-relative; `''` where the path is unknown. */
  readonly reaches: Array<string>;
}

/** What the walk records: lists a followed load reads, and members by their object. */
interface Seen {
  readonly listed: Set<Node>;
  readonly memberOf: Map<Node, Node>;
  readonly escapes: Escapes;
}

// A list a component loads: `namespaces={[a]}`, or Vue's `:namespaces="[a]"`.
const LIST_PROP = /\s:?namespaces=["{]\s*$/;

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

function walk(program: Node, { text, calls, imports, followed, values }: Scanned): Seen {
  const escapes: Escapes = { namespaces: new Set(), reaches: [] };
  const seen: Seen = { listed: new Set(), memberOf: new Map(), escapes };
  const named = namedImports(program);
  // Loads whose list counts as listed though no name holds the result.
  const dropped = new Set<unknown>();
  let tree: Tree | undefined;
  const list = (node: unknown): void => {
    const elements = isNode(node) && node.type === 'ArrayExpression' ? node['elements'] : [];
    for (const element of elements as Array<unknown>) {
      if (isNode(element)) {
        seen.listed.add(element);
      }
    }
  };
  const reexported = (source: unknown): void => {
    const name = namespaceOf(source);
    if (name !== undefined) {
      escapes.namespaces.add(name);
    }
  };
  const loader = (node: Node): void => {
    for (const reach of loaderReach(node) ?? []) {
      const name = 'module' in reach ? namespaceOfPath(reach.module) : undefined;
      if ('namespace' in reach) {
        escapes.namespaces.add(reach.namespace);
      } else if ('folder' in reach) {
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
        reexported(node['source']);
      }
    },
    ExportNamedDeclaration(node): void {
      reexported(node.source);
    },
    ExportAllDeclaration(node): void {
      reexported(node.source);
    },
    TSImportEqualsDeclaration(declaration): void {
      const reference = (declaration as unknown as Node)['moduleReference'] as Node;
      reexported(reference['expression']);
    },
    ImportExpression(node): void {
      loader(node as unknown as Node);
    },
    ExpressionStatement(statement): void {
      const node = statement as unknown as Node;
      if (drops(node, values)) {
        dropped.add(unwrapped(node['expression']));
      }
    },
    Property(property): void {
      const node = property as unknown as Node;
      if (keyName(node) !== 'namespaces') {
        return;
      }
      tree ??= treeOf(program, values);
      const object = tree.parents.get(node);
      if (object?.type === 'ObjectExpression' && !passesOnList(object, tree)) {
        list(node['value']);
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
      const [first] = call['arguments'] as Array<Node>;
      loader(call);
      const loads = loaderOf(call, calls);
      if (loads === 'applied') {
        escapes.reaches.push('');
      }
      if (loads === undefined || loads === 'applied' || !first) {
        return;
      }
      // A list the scan cannot read may hold any namespace, as a route's data or a prop does.
      const hook = loads === 'hook';
      const any =
        listOf(call['arguments'] as Array<Node>, { imports, hook })?.includes(ANY) === true;
      if (any && !followed.has(call)) {
        tree ??= treeOf(program, values);
        if (!discards(call, tree)) {
          escapes.reaches.push('');
        }
      }
      if (first.type !== 'ArrayExpression') {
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
      // A statement is entered before the calls in it, so `dropped` already holds its own.
      if (followed.has(call) || dropped.has(call)) {
        list(first);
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

/** What the functions around `arguments` hold in their parameters, which it passes on. */
const passedArguments = (id: Node, bindings: ReadonlyArray<Binding>): Array<string> =>
  bindings.flatMap((binding) => {
    const { scope } = binding;
    const around = FUNCTIONS.has(scope.type) && scope.start <= id.start && id.start < scope.end;
    return around && 'namespaces' in binding ? binding.namespaces : [];
  });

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
    const binding = read.has(id) ? undefined : resolve(bindings, { name, position: id.start });
    const held = [...heldBy(binding, { id, seen, scanned })];
    markRead(scanned.hookReads, { origin: binding?.origin, namespaces: held });
    const member = seen.memberOf.get(id);
    // A hook of the app's own may return `t` itself, so another member may read any.
    if (binding && 'hook' in binding && member && segmentOf(member)?.name !== 't') {
      markRead(scanned.hookReads, { origin: binding.origin, namespaces: binding.hook });
    }
    if (name === 'arguments' && !binding) {
      held.push(...passedArguments(id, bindings));
    }
    for (const namespace of held) {
      if (namespace === ANY) {
        seen.escapes.reaches.push('');
      } else {
        seen.escapes.namespaces.add(namespace);
      }
    }
  }
  return seen.escapes;
}
