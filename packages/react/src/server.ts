/**
 * @file The `react-server` entry: React's server build has no `createContext`, so Server Components
 * get `createParla` and the types without the hooks.
 */

import { createParla as createCoreParla } from '@parlajs/core';
import type {
  Loaded as CoreLoaded,
  Namespace,
  Parla as CoreParla,
  ParlaOptions as CoreParlaOptions,
  Translations as CoreTranslations,
  WrapRich as CoreWrapRich,
} from '@parlajs/core';
import { createElement, Fragment } from 'react';
import type { ReactNode } from 'react';

// What apps and generated catalogs import of core.
export * from '@parlajs/core/app';

/* Core's types with rich text as a `ReactNode`. */
export type Parla = CoreParla<ReactNode>;
export type ParlaOptions = CoreParlaOptions<ReactNode>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, ReactNode>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, ReactNode>;
type WrapRich = CoreWrapRich<ReactNode>;

/** Children passed as arguments, so React does not ask for keys. */
const wrapRich: WrapRich = (parts) => createElement(Fragment, null, ...parts);

/** `createParla` from `@parlajs/core`, with rich text rendered as React nodes. */
export function createParla(options: ParlaOptions): Parla {
  return createCoreParla<ReactNode>({ wrapRich, ...options });
}
