// What adapters re-export, then what an app without one needs.
export * from './app.ts';
export { escapeHtml } from './escape.ts';
export type { Parla, ParlaOptions } from './instance.ts';
export type { TagRegistry, WrapTag } from './markup.ts';
export type { Loaded, Translations } from './namespace.ts';
export { createParla } from './parla.ts';
export type { WrapRich } from './runtime.ts';
