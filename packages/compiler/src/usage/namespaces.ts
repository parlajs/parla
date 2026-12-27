import { isNode, stringValue, WRAPPERS } from './ast.ts';
import type { Node } from './ast.ts';

// Parla writes each namespace to `namespaces/<name>.js`, so the path names it whatever the binding.
// A bundler needs no extension, and may take another, or a query.
const FILE = String.raw`\/(?<name>[^/?#]+?)(?:\.d)?(?:\.[cm]?[jt]sx?)?(?:[?#].*)?$`;
const NAMESPACE_MODULE = new RegExp(String.raw`\/namespaces${FILE}`);
const MODULE = new RegExp(FILE);

/** The namespace a module path names, as `…/namespaces/checkout.js`. */
export const namespaceOfPath = (path: string): string | undefined =>
  NAMESPACE_MODULE.exec(path)?.groups?.['name'];

/** The namespace a module may be by its file's name, as `#ns/checkout.js`, wherever its folder. */
export const namespaceOfFile = (path: string): string | undefined =>
  MODULE.exec(path)?.groups?.['name'];

/** The namespace a module specifier names. */
export const namespaceOf = (source: unknown): string | undefined =>
  namespaceOfPath(stringValue(source) ?? '');

// A module path in any text, `.mdx` say: `…/namespaces/checkout.js'`.
const MENTION =
  /(?<=\/namespaces\/)[\w.-]+?(?=(?:\.d)?(?:\.[cm]?[jt]sx?)?(?:[?#][^"'`\s]*)?["'`])/g;

/** The namespaces whose modules a text names. */
export const mentionedNamespaces = (text: string): Array<string> =>
  [...text.matchAll(MENTION)].map(([name]) => name);

// A loader whose path is not one plain string: a glob, a context, or `import(path)` built at run time.
const LOADER =
  /import\.meta\.(?:glob|webpackContext)|require\.context|\b(?:import|require)\s*\((?!\s*(?<quote>["'])[^"'`$]*\k<quote>\s*\))/;

/** Whether a text the parser could not read loads a module by a path it builds. */
export const mentionsLoader = (text: string): boolean => LOADER.test(text);

/** What a text the scan could not read may read: the namespaces it names, or any it may load. */
export function unreadEscapes(
  text: string,
  callees: ReadonlySet<string>,
): { escaped: Set<string>; reaches: Array<string> } {
  const hooks = [...callees].map((name) => name.replaceAll('$', String.raw`\$`)).join('|');
  // A load of a list other than `[a, b]` may read any namespace.
  const load = new RegExp(
    String.raw`(?:\.load(?:ed)?|\b(?:${hooks}))\s*\(\s*(?![)"'\x60]|\[[\w$\s,]*\])`,
  );
  const any = mentionsLoader(text) || load.test(text);
  return { escaped: new Set(mentionedNamespaces(text)), reaches: any ? [''] : [] };
}

/** Local names of the namespace objects a file imports, to their namespace. */
export function namespaceImports(program: Node): Map<string, string> {
  const out = new Map<string, string>();
  for (const statement of program['body'] as Array<Node>) {
    const name =
      statement.type === 'ImportDeclaration' ? namespaceOf(statement['source']) : undefined;
    for (const specifier of name ? (statement['specifiers'] as Array<Node>) : []) {
      const { local } = specifier;
      if (specifier.type === 'ImportSpecifier' && isNode(local)) {
        out.set(local['name'] as string, name as string);
      }
    }
  }
  return out;
}

/** `[a, b]`; undefined unless every element is an imported namespace object. */
function namespacesOf(
  arg: unknown,
  imports: ReadonlyMap<string, string>,
): Array<string> | undefined {
  if (!isNode(arg) || arg.type !== 'ArrayExpression') {
    return undefined;
  }
  const namespaces = (arg['elements'] as Array<unknown>).map((element) =>
    isNode(element) && element.type === 'Identifier'
      ? imports.get(element['name'] as string)
      : undefined,
  );
  return namespaces.every((ns) => ns !== undefined) ? namespaces : undefined;
}

/** What a `t` loaded from a list the scan cannot read holds: any namespace. */
export const ANY = '*';

/** Whether a `t` of `namespaces` holds `name`. */
export const holdsNamespace = (namespaces: ReadonlyArray<string>, name: string): boolean =>
  namespaces.includes(name) || namespaces.includes(ANY);

// What may evaluate to a list, `page.namespaces` say: a string, an object or a function cannot.
const LISTY = new Set([
  'Identifier',
  'MemberExpression',
  'ArrayExpression',
  'CallExpression',
  'ConditionalExpression',
  'LogicalExpression',
  'AwaitExpression',
  'ThisExpression',
  ...WRAPPERS,
]);

/**
 * The namespaces a call's first argument lists, or `[ANY]` where the scan cannot read it: a hook's
 * only argument, as one of another signature may take more, or `load(list, locale)`'s first.
 */
export function listOf(
  args: ReadonlyArray<Node>,
  { imports, hook }: { imports: ReadonlyMap<string, string>; hook: boolean },
): Array<string> | undefined {
  const [list] = args;
  const namespaces = namespacesOf(list, imports);
  const readable = !hook || args.length === 1;
  return namespaces ?? (readable && list && LISTY.has(list.type) ? [ANY] : undefined);
}

/** `Translations<typeof a | typeof b>` → the namespaces of `a` and `b`; undefined for anything else. */
export function translationsOf(
  type: unknown,
  imports: ReadonlyMap<string, string>,
): Array<string> | undefined {
  if (!isNode(type) || type.type !== 'TSTypeReference') {
    return undefined;
  }
  const name = type['typeName'];
  const arg = ((type['typeArguments'] as Node | null)?.['params'] as Array<Node> | undefined)?.at(
    0,
  );
  if (!isNode(name) || name['name'] !== 'Translations' || !arg) {
    return undefined;
  }
  const queries = arg.type === 'TSUnionType' ? (arg['types'] as Array<Node>) : [arg];
  const namespaces = queries.map((query) => {
    const expr = query['exprName'];
    return query.type === 'TSTypeQuery' && isNode(expr)
      ? imports.get(expr['name'] as string)
      : undefined;
  });
  return namespaces.every((ns) => ns !== undefined) ? namespaces : undefined;
}
