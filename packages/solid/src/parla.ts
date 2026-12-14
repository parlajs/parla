import type {
  Loaded as CoreLoaded,
  Namespace,
  Parla as CoreParla,
  ParlaOptions as CoreParlaOptions,
  Translations as CoreTranslations,
} from '@parlajs/core';
import { createParlaWith } from '@parlajs/core/adapter';
import type { Element } from 'solid-js';

/* Core's types with rich text as a Solid `Element`. */
export type Parla = CoreParla<Element>;
export type ParlaOptions = CoreParlaOptions<Element>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, Element>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, Element>;

/** `createParla` from `@parlajs/core`, with rich text as Solid elements. */
// No `wrapRich`: core's array of parts is an `Element` already.
export const createParla = (options: ParlaOptions): Parla => createParlaWith<Element>(options, {});
