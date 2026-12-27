import { isNode, segmentOf, stringValue } from './ast.ts';
import type { Node } from './ast.ts';
import { namespaceOfFile, namespaceOfPath } from './namespaces.ts';

/** What a loader may load: one module, or anything below a folder, `''` where the path is unknown. */
export type Reach =
  | { readonly module: string }
  | { readonly folder: string }
  // An alias's module, which may be the namespace its file is named after.
  | { readonly namespace: string };

// An alias may point anywhere: `#ns/…`, `~/…`, `@/…`.
const ALIAS = /^(?:#|~|@\/)/;

/** The folder a path begins in, as written: relative or root-relative, else unknown. */
function folderOf(prefix: string): string {
  return /^\.{0,2}\//.test(prefix) ? prefix.slice(0, prefix.lastIndexOf('/') + 1) : '';
}

/** The text a template with no expressions, or a string, holds. */
function textOf(node: unknown): string | undefined {
  const quasis = isNode(node) && node.type === 'TemplateLiteral' ? node['quasis'] : undefined;
  if (Array.isArray(quasis) && quasis.length === 1) {
    return (quasis[0] as { value: { cooked: string } }).value.cooked;
  }
  return stringValue(node);
}

/** The static text a path built at run time begins with: a template's first part, or `'…' + x`. */
function prefixOf(node: unknown): string {
  let current = node;
  while (isNode(current) && current.type === 'BinaryExpression' && current['operator'] === '+') {
    current = current['left'];
  }
  if (isNode(current) && current.type === 'TemplateLiteral') {
    return (current['quasis'] as Array<{ value: { cooked: string } }>)[0]?.value.cooked ?? '';
  }
  return current === node ? '' : (stringValue(current) ?? '');
}

/** `import(path)` or `require(path)`. */
function pathReach(arg: unknown): Reach {
  const text = textOf(arg);
  if (text === undefined) {
    return { folder: folderOf(prefixOf(arg)) };
  }
  if (!ALIAS.test(text)) {
    return { module: text };
  }
  // An alias may point at the namespaces folder, but a whole path names one module in it.
  const namespace = namespaceOfFile(text);
  return namespace === undefined ? { folder: '' } : { namespace };
}

/** `import.meta.glob(patterns)`: the folder each pattern begins in, before its first wildcard. */
function globReach(arg: unknown): Array<Reach> {
  const patterns = isNode(arg) && arg.type === 'ArrayExpression' ? arg['elements'] : [arg];
  return (patterns as Array<unknown>).flatMap((pattern) => {
    const text = textOf(pattern);
    if (text?.startsWith('!')) {
      return [];
    }
    return [{ folder: text === undefined ? '' : folderOf(text.split(/[*?[{(]/)[0] ?? '') }];
  });
}

/** A namespace's module path any other call is given, as `createRequire`'s function is. */
function namespacePath(arg: unknown): Array<Reach> | undefined {
  const text = textOf(arg);
  if (text !== undefined) {
    const name = namespaceOfPath(text);
    // A glob, `glob('./namespaces/*.js')`, reaches its folder.
    if (name !== undefined && /[*?[{]/.test(name)) {
      return globReach(arg);
    }
    return name === undefined ? undefined : [{ module: text }];
  }
  // A relative or root-relative folder: a URL's is no module's.
  const folder = folderOf(prefixOf(arg));
  return folder.includes('namespaces/') ? [{ folder }] : undefined;
}

/** What a call may load as a module: `import()`, `require`, a glob or a context; undefined for any other. */
export function loaderReach(node: Node): Array<Reach> | undefined {
  if (node.type === 'ImportExpression') {
    return [pathReach(node['source'])];
  }
  const { callee } = node;
  const [arg] = node['arguments'] as Array<unknown>;
  if (node.type !== 'CallExpression' || !isNode(callee)) {
    return undefined;
  }
  if (callee.type === 'Identifier' && callee['name'] === 'require') {
    return [pathReach(arg)];
  }
  const member = callee.type === 'MemberExpression' ? segmentOf(callee)?.name : undefined;
  const { object } = callee;
  // `import.meta.x` → `x`.
  const meta = isNode(object) && object.type === 'MetaProperty' ? member : undefined;
  if (meta === 'glob') {
    return globReach(arg);
  }
  const isContext =
    meta === 'webpackContext' ||
    (member === 'context' && isNode(object) && object['name'] === 'require');
  if (!isContext) {
    return namespacePath(arg);
  }
  const folder = textOf(arg);
  return [{ folder: folder === undefined ? '' : folderOf(folder.replace(/\/?$/, '/')) }];
}
