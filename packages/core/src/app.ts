/**
 * @file What a framework adapter re-exports of core, beside its own `createParla` and types: what
 * apps and generated catalogs import.
 */

export { parseAcceptLanguage } from './acceptLanguage.ts';
export type {
  Catalog,
  FunctionName,
  FunctionRegistry,
  Locale,
  LocaleRegistry,
  MarkupName,
  MarkupRegistry,
} from './catalog.ts';
export { textDirection } from './direction.ts';
export type { Markup } from './markup.ts';
export { matchLocale } from './match.ts';
export type { Namespace, NamespaceKind, Text } from './namespace.ts';
export type { MessageFunction, MessageFunctionInput } from './runtime.ts';
