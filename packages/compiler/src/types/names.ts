const IDENT = /^[A-Za-z_$][\w$]*$/;

export const prop = (name: string): string => (IDENT.test(name) ? name : JSON.stringify(name));

// Not valid as a `const` name in a module, or a built-in TypeScript rejects as one.
const RESERVED = new Set([
  'arguments',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'eval',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'globalThis',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'null',
  'package',
  'private',
  'protected',
  'public',
  'return',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'undefined',
  'var',
  'void',
  'while',
  'with',
  'yield',
]);

/** A namespace's name is its export, its module and its key in `t`, so it must be one name for all. */
export const isIdentifier = (name: string): boolean => IDENT.test(name) && !RESERVED.has(name);

/** `checkout` → `CheckoutMessages`; `Namespace` would make a kind shadowing the imported `NamespaceKind`. */
export function interfaceName(namespace: string): string {
  const pascal = namespace.charAt(0).toUpperCase() + namespace.slice(1);
  return `${pascal === 'Namespace' ? '_' : ''}${pascal}Messages`;
}
