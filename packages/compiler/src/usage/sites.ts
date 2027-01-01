import { isNode, keyName, segmentOf, stringValue } from './ast.ts';
import type { Node } from './ast.ts';
import type { Range } from './chains.ts';

/** A namespace a list names, and where. */
export interface Listed {
  readonly namespace: string;
  readonly range: Range;
}

/** What a file loads, and the namespaces its Vue or Svelte `useParla` calls read. */
export interface Sites {
  readonly loads: Array<string>;
  readonly reads: Array<Listed>;
}

// React's and Solid's `useParla` load what they name; these only read what is loaded.
const READ_ONLY = new Set(['@parlajs/svelte', '@parlajs/vue']);
// No closing `}`: a file of lists that never close would take quadratic time.
const TEMPLATE_LIST = /\s:?namespaces=(?:"(?<quoted>[^"]*)"|\{(?<braced>[^}]*))/g;
const NAME = /[A-Za-z_$][\w$]*/g;

/** Local names of `useParla` from an adapter that only reads. */
function readersOf(program: Node): Set<string> {
  const out = new Set<string>();
  for (const statement of program['body'] as Array<Node>) {
    const source = statement.type === 'ImportDeclaration' ? stringValue(statement['source']) : '';
    for (const specifier of READ_ONLY.has(source ?? '')
      ? (statement['specifiers'] as Array<Node>)
      : []) {
      const { imported, local } = specifier;
      if (isNode(imported) && imported['name'] === 'useParla' && isNode(local)) {
        out.add(local['name'] as string);
      }
    }
  }
  return out;
}

/** The namespace objects among `[a, b]`'s elements. */
export function listed(arg: unknown, imports: ReadonlyMap<string, string>): Array<Listed> {
  const elements = isNode(arg) && arg.type === 'ArrayExpression' ? arg['elements'] : [];
  return (elements as Array<unknown>).flatMap((node) => {
    const namespace = isNode(node) ? imports.get(node['name'] as string) : undefined;
    return isNode(node) && namespace !== undefined
      ? [{ namespace, range: { start: node.start, end: node.end } }]
      : [];
  });
}

/** A list some code loads: `x.load([…])`, or a `namespaces: […]` option. */
function loadedList(node: Node): unknown {
  const { callee, value } = node;
  if (node.type === 'CallExpression' && isNode(callee) && callee.type === 'MemberExpression') {
    return segmentOf(callee)?.name === 'load' ? (node['arguments'] as Array<Node>)[0] : undefined;
  }
  return node.type === 'Property' && keyName(node) === 'namespaces' ? value : undefined;
}

/** What a file loads, and what its Vue or Svelte `useParla` calls read. */
export function sitesOf(
  program: Node,
  { text, imports }: { text: string; imports: ReadonlyMap<string, string> },
): Sites {
  const readers = readersOf(program);
  const sites: Sites = { loads: [], reads: [] };
  const visit = (node: Node): void => {
    const { callee } = node;
    const [first] = (node['arguments'] as Array<Node> | undefined) ?? [];
    if (node.type === 'CallExpression' && isNode(callee) && readers.has(callee['name'] as string)) {
      sites.reads.push(...listed(first, imports));
    }
    sites.loads.push(...listed(loadedList(node), imports).map(({ namespace }) => namespace));
    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (isNode(child)) {
          visit(child);
        }
      }
    }
  };
  visit(program);
  // `<ParlaLoad :namespaces="[a]">`, or `namespaces={[a]}` in Svelte or JSX.
  for (const match of text.matchAll(TEMPLATE_LIST)) {
    const list = match.groups?.['quoted'] ?? match.groups?.['braced'] ?? '';
    for (const [name] of list.matchAll(NAME)) {
      const namespace = imports.get(name);
      if (namespace !== undefined) {
        sites.loads.push(namespace);
      }
    }
  }
  return sites;
}
