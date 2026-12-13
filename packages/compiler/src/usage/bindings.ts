import { isNode, segmentOf, stringValue, WRAPPERS } from './ast.ts';
import type { Node } from './ast.ts';
import { loaderOf } from './calls.ts';
import type { Calls } from './calls.ts';
import { ANY, holdsNamespace, listOf, translationsOf } from './namespaces.ts';

/** What a name holds: a `t`, one namespace's messages, a hook's result with a `t`, or a promise of `t`. */
type Holds =
  | { readonly namespaces: ReadonlyArray<string> }
  // `any` where a `t` of any namespace was taken apart: the name may hold no namespace's.
  | { readonly namespace: string; readonly any?: true }
  | { readonly hook: ReadonlyArray<string> }
  | { readonly promise: ReadonlyArray<string> };

/** A name that holds messages, visible inside `scope`. */
export type Binding = Holds & { readonly name: string; readonly scope: Node };

/** The innermost binding of `name` whose scope holds `position`. */
export function resolve(
  bindings: ReadonlyArray<Binding>,
  { name, position }: { name: string; position: number },
): Binding | undefined {
  let best: Binding | undefined;
  for (const binding of bindings) {
    const { scope } = binding;
    const inside = binding.name === name && scope.start <= position && position < scope.end;
    if (inside && (!best || scope.end - scope.start < best.scope.end - best.scope.start)) {
      best = binding;
    }
  }
  return best;
}

export const FUNCTIONS = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);

// Where `let` and `const` are scoped, beside functions.
const BLOCKS = new Set([
  'BlockStatement',
  'StaticBlock',
  'SwitchStatement',
  'CatchClause',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
]);

type Named = Holds & { readonly name: string };

/** A pattern's properties by key, or undefined where a rest or computed key hides one. */
function patternEntries(pattern: Node): Array<[string, Node]> | undefined {
  const entries: Array<[string, Node]> = [];
  for (const property of pattern['properties'] as Array<Node>) {
    const { key, value } = property;
    if (property.type !== 'Property' || property['computed'] || !isNode(key) || !isNode(value)) {
      return undefined;
    }
    entries.push([stringValue(key) ?? (key['name'] as string), value]);
  }
  return entries;
}

/** The local name `t` is bound to in `{ t }` or `{ t: alias }`: `null` without `t`, undefined unfollowed. */
function tName(pattern: Node): string | null | undefined {
  const entries = patternEntries(pattern);
  const value = entries?.find(([key]) => key === 't')?.[1];
  if (!entries || !value) {
    return entries && null;
  }
  return value.type === 'Identifier' ? (value['name'] as string) : undefined;
}

/** `const t = …`, or `const { checkout: messages } = …`, of a `t`; undefined where a name is unfollowed. */
function boundNames(id: unknown, namespaces: ReadonlyArray<string>): Array<Named> | undefined {
  if (isNode(id) && id.type === 'Identifier') {
    return [{ name: id['name'] as string, namespaces }];
  }
  const entries = isNode(id) && id.type === 'ObjectPattern' ? patternEntries(id) : undefined;
  const named: Array<Named> = [];
  for (const [namespace, value] of entries ?? []) {
    if (value.type !== 'Identifier') {
      return undefined;
    }
    if (holdsNamespace(namespaces, namespace)) {
      const any = !namespaces.includes(namespace) && namespaces.includes(ANY);
      named.push({ name: value['name'] as string, namespace, ...(any && { any }) });
    }
  }
  return entries && named;
}

/** `t: Translations<typeof ns>`, or `{ t }: { t: Translations<typeof ns> }`, in a function's params. */
function paramBinding(
  param: Node,
  imports: ReadonlyMap<string, string>,
): [string, Array<string>] | undefined {
  const type = (param['typeAnnotation'] as Node | null)?.['typeAnnotation'];
  if (param.type === 'Identifier') {
    const namespaces = translationsOf(type, imports);
    return namespaces && [param['name'] as string, namespaces];
  }
  const name = param.type === 'ObjectPattern' ? tName(param) : undefined;
  if (!isNode(type) || type.type !== 'TSTypeLiteral' || name === undefined || name === null) {
    return undefined;
  }
  for (const member of type['members'] as Array<Node>) {
    const { key } = member;
    if (member.type === 'TSPropertySignature' && isNode(key) && key['name'] === 't') {
      const annotation = (member['typeAnnotation'] as Node | null)?.['typeAnnotation'];
      const namespaces = translationsOf(annotation, imports);
      return namespaces && [name, namespaces];
    }
  }
  return undefined;
}

interface Collect {
  /** The innermost function around the node, or the program. */
  readonly scope: Node;
  /** The innermost block around the node. */
  readonly block?: Node;
  /** Where the declaration around a declarator puts its names. */
  readonly declares?: Node | undefined;
  /** Whether the declaration around a declarator is exported, so other files read its names. */
  readonly exported?: boolean;
  readonly calls: Calls;
  readonly imports: ReadonlyMap<string, string>;
  /** The last pass's bindings, so a name resolves to one declared below it. */
  readonly known: ReadonlyArray<Binding>;
  readonly out: Array<Binding>;
  /** Loads, promises and hooks' `.t` whose result a name holds: all others escape. */
  readonly followed: Set<Node>;
}

type Context = Omit<Collect, 'scope' | 'block' | 'declares' | 'exported'> & {
  readonly position: number;
};

/** What `await x`, `x!`, `(x)` or Svelte's `$derived(x)` wraps. */
function wrapped(node: Node): unknown {
  if (node.type === 'AwaitExpression' || WRAPPERS.has(node.type)) {
    return node['argument'] ?? node['expression'];
  }
  const { callee } = node;
  const args = node['arguments'] as Array<unknown> | undefined;
  const isDerived = isNode(callee) && callee['name'] === '$derived' && args?.length === 1;
  return node.type === 'CallExpression' && isDerived ? args[0] : undefined;
}

function unwrap(node: unknown): { node: unknown; awaited: boolean } {
  let current = node;
  let awaited = false;
  let next = isNode(current) ? wrapped(current) : undefined;
  while (next !== undefined) {
    awaited ||= (current as Node).type === 'AwaitExpression';
    current = next;
    next = isNode(current) ? wrapped(current) : undefined;
  }
  return { node: current, awaited };
}

/** A hook's result, `x.load([…])` awaited or not, or `x.loaded([…])`. */
function called(
  node: Node,
  { awaited, calls, imports }: Context & { awaited: boolean },
): Holds | undefined {
  const loader = loaderOf(node, calls);
  const hook = loader === 'hook';
  const namespaces =
    loader && loader !== 'applied'
      ? listOf(node['arguments'] as Array<Node>, { imports, hook })
      : undefined;
  if (!namespaces) {
    return undefined;
  }
  if (hook) {
    return { hook: namespaces };
  }
  return loader === 'loaded' || awaited ? { namespaces } : { promise: namespaces };
}

/** What a declaration's `init` holds, if anything Parla's, and the node whose result it is. */
function holdsOf(init: unknown, context: Context): { holds: Holds; from: Node } | undefined {
  const { node, awaited } = unwrap(init);
  if (!isNode(node)) {
    return undefined;
  }
  if (node.type === 'CallExpression') {
    const holds = called(node, { ...context, awaited });
    return holds && { holds, from: node };
  }
  // `messages.t` of a hook's result, or a promise of `t`.
  const held = node.type === 'MemberExpression' ? node['object'] : node;
  const known = context.known.length > 0 ? context.known : context.out;
  const binding =
    isNode(held) && held.type === 'Identifier'
      ? resolve(known, { name: held['name'] as string, position: context.position })
      : undefined;
  if (binding && 'hook' in binding && held !== node && segmentOf(node)?.name === 't') {
    return { holds: { namespaces: binding.hook }, from: node };
  }
  if (binding && 'promise' in binding && held === node) {
    const { promise } = binding;
    return { holds: awaited ? { namespaces: promise } : { promise }, from: node };
  }
  return undefined;
}

/** The names `id` binds to what `holds` holds; undefined where one is unfollowed. */
function bind(id: unknown, holds: Holds): Array<Named> | undefined {
  if ('namespaces' in holds) {
    return boundNames(id, holds.namespaces);
  }
  if (isNode(id) && id.type === 'Identifier') {
    return [{ ...holds, name: id['name'] as string }];
  }
  const name = 'hook' in holds && isNode(id) && id.type === 'ObjectPattern' ? tName(id) : undefined;
  if (name === undefined || !('hook' in holds)) {
    return undefined;
  }
  return name === null ? [] : [{ name, namespaces: holds.hook }];
}

/** `promise.then((t) => …)` on a promise of `t`. */
function thenBindings(node: Node, context: Context): Array<Binding> {
  const { callee } = node;
  if (node.type !== 'CallExpression' || !isNode(callee) || segmentOf(callee)?.name !== 'then') {
    return [];
  }
  const [callback] = node['arguments'] as Array<Node>;
  const [param] =
    isNode(callback) && FUNCTIONS.has(callback.type) ? (callback['params'] as Array<Node>) : [];
  const held = holdsOf(callee['object'], context);
  const bound = param && held && 'promise' in held.holds && boundNames(param, held.holds.promise);
  if (!held || !bound) {
    return [];
  }
  context.followed.add(held.from);
  return bound.map((named) => ({ ...named, scope: callback as Node }));
}

export function collectBindings(node: Node, collect: Collect): void {
  const { scope, out } = collect;
  const isFunction = FUNCTIONS.has(node.type);
  const inner = isFunction ? node : scope;
  const block = isFunction || BLOCKS.has(node.type) ? node : (collect.block ?? scope);
  for (const param of isFunction ? (node['params'] as Array<Node>) : []) {
    const binding = paramBinding(param, collect.imports);
    if (binding) {
      out.push({ name: binding[0], namespaces: binding[1], scope: node });
    }
  }
  if (node.type === 'VariableDeclarator') {
    const held = holdsOf(node['init'], { ...collect, position: node.start });
    const bound = held && bind(node['id'], held.holds);
    if (held && bound && !collect.exported) {
      collect.followed.add(held.from);
    }
    for (const named of bound ?? []) {
      out.push({ ...named, scope: collect.declares ?? inner });
    }
  } else if (node.type === 'CallExpression') {
    out.push(...thenBindings(node, { ...collect, position: node.start }));
  }
  let declares: Node | undefined;
  if (node.type === 'VariableDeclaration') {
    declares = node['kind'] === 'var' ? inner : block;
  }
  const exported =
    node.type === 'ExportNamedDeclaration' ||
    (collect.exported === true && node.type === 'VariableDeclaration');
  // The same object where nothing changes: one per node took a twelfth of a scan.
  const same =
    inner === scope &&
    block === collect.block &&
    declares === collect.declares &&
    exported === collect.exported;
  const within = same ? collect : { ...collect, scope: inner, block, declares, exported };
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value) {
        if (isNode(child)) {
          collectBindings(child, within);
        }
      }
    } else if (isNode(value)) {
      collectBindings(value, within);
    }
  }
}
