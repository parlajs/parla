import { isNode, segmentOf, WRAPPERS } from './ast.ts';
import type { Node } from './ast.ts';
import { FUNCTIONS } from './bindings.ts';
import type { Range } from './braces.ts';
import { valuesIn } from './values.ts';

/** A file's nodes by parent, and its value names by name, to follow where a value goes. */
export interface Tree {
  readonly parents: ReadonlyMap<Node, Node>;
  readonly names: ReadonlyMap<string, ReadonlyArray<Node>>;
  /** A template's value expressions, each written as a statement of its own. */
  readonly values: ReadonlyArray<Range>;
}

/** Whether an expression statement drops its value: a template expression's is used. */
export const drops = (statement: Node, values: ReadonlyArray<Range>): boolean =>
  statement.type === 'ExpressionStatement' &&
  !values.some(([start, end]) => start <= statement.start + 1 && statement.start < end);

/** Built only for a file with a `namespaces` option: most have none. */
export function treeOf(program: Node, template: ReadonlyArray<Range>): Tree {
  const parents = new Map<Node, Node>();
  const stack = [program];
  for (let node = stack.pop(); node; node = stack.pop()) {
    for (const child of Object.values(node).flat()) {
      if (isNode(child)) {
        parents.set(child, node);
        stack.push(child);
      }
    }
  }
  const names = new Map<string, Array<Node>>();
  const values: Array<Node> = [];
  valuesIn(program, values);
  for (const id of values) {
    const name = id['name'] as string;
    const same = names.get(name) ?? [];
    same.push(id);
    names.set(name, same);
  }
  return { parents, names, values: template };
}

// What hands its operand on as it is, or as one of two.
const PASSING = new Set([
  ...WRAPPERS,
  'AwaitExpression',
  'ConditionalExpression',
  'LogicalExpression',
]);

const isVoid = (node: Node): boolean =>
  node.type === 'UnaryExpression' && node['operator'] === 'void';

/** The node `node` stands for past what hands it on unchanged, and that node's parent. */
function outer(node: Node, { parents }: Tree): { value: Node; parent: Node | undefined } {
  let value = node;
  let parent = parents.get(value);
  while (parent && (PASSING.has(parent.type) || isVoid(parent))) {
    value = parent;
    parent = parents.get(value);
  }
  return { value, parent };
}

/** Whether a call's result is dropped: `x();`, `await x();` or `void x();`. */
const isDropped = (call: Node, tree: Tree): boolean => {
  const { parent } = outer(call, tree);
  return parent !== undefined && drops(parent, tree.values);
};

/** The function whose result `value`, its arrow body or a `return`'s argument, is. */
function returnedBy(value: Node, { parent, tree }: { parent: Node; tree: Tree }): Node | undefined {
  if (parent.type === 'ArrowFunctionExpression') {
    return parent['body'] === value ? parent : undefined;
  }
  let node = parent.type === 'ReturnStatement' ? tree.parents.get(parent) : undefined;
  while (node && !FUNCTIONS.has(node.type)) {
    node = tree.parents.get(node);
  }
  return node;
}

/**
 * Whether a call's result is dropped, or returned by a callback to a call whose result is: a
 * router guard's `(to) => parla.load(to.meta.namespaces)`.
 */
export function discards(call: Node, tree: Tree): boolean {
  const { value, parent } = outer(call, tree);
  if (!parent || drops(parent, tree.values)) {
    return parent !== undefined;
  }
  const callback = returnedBy(value, { parent, tree });
  const caller = callback && tree.parents.get(callback);
  const args = caller?.type === 'CallExpression' ? (caller['arguments'] as Array<Node>) : [];
  return callback !== undefined && args.includes(callback) && isDropped(caller as Node, tree);
}

// Calls whose later arguments are an element's props: `h(ParlaLoad, { namespaces })`.
const ELEMENT = /^_*(?:h|createElement|createVNode|createComponent|jsxs?|jsxDEV)$/;

const calleeName = (callee: Node): unknown =>
  callee.type === 'Identifier' ? callee['name'] : segmentOf(callee)?.name;

// Past this many names holding one another, a list counts as passed on.
const DEPTH = 8;

/** Whether a literal holding a `namespaces` list, `direct`ly or deeper, may reach a `t` the scan misses. */
function mayReachT(
  node: Node,
  { direct, depth }: { direct: boolean; depth: number },
  tree: Tree,
): boolean {
  let { value, parent } = outer(node, tree);
  let holds = direct;
  // A route's `meta` in its record, or the record in a list, is data; a spread copies the list.
  for (;;) {
    let holder: Node | undefined;
    if (
      parent?.type === 'ArrayExpression' ||
      (parent?.type === 'Property' && parent['value'] === value)
    ) {
      holder = parent.type === 'Property' ? tree.parents.get(parent) : parent;
      holds = false;
    } else if (
      parent?.type === 'SpreadElement' &&
      tree.parents.get(parent)?.type === 'ObjectExpression'
    ) {
      holder = tree.parents.get(parent);
    }
    if (!holder) {
      break;
    }
    ({ value, parent } = outer(holder, tree));
  }
  if (!parent) {
    return false;
  }
  if (parent.type === 'MemberExpression') {
    return true;
  }
  if (parent.type === 'CallExpression' || parent.type === 'NewExpression') {
    const args = parent['arguments'] as Array<Node>;
    const props =
      args.indexOf(value) > 0 && ELEMENT.test(String(calleeName(parent['callee'] as Node)));
    return holds && !isDropped(parent, tree) && !props;
  }
  if (parent.type === 'VariableDeclarator') {
    const id = parent['id'] as Node;
    if (id.type !== 'Identifier' || depth === DEPTH) {
      return true;
    }
    const references = tree.names.get(id['name'] as string) ?? [];
    return references.some((ref) => mayReachT(ref, { direct: holds, depth: depth + 1 }, tree));
  }
  return holds && !parent.type.startsWith('Export');
}

/**
 * Whether the object holding a `namespaces` list may hand it to a `t` the scan misses: read back
 * through a member or destructured, or passed whole to a call whose result is used.
 */
export const passesOnList = (object: Node, tree: Tree): boolean =>
  mayReachT(object, { direct: true, depth: 0 }, tree);
