import { createParla as createCoreParla } from '@parlajs/core';
import type {
  Loaded as CoreLoaded,
  Namespace,
  Parla as CoreParla,
  ParlaOptions as CoreParlaOptions,
  Translations as CoreTranslations,
  WrapTag,
} from '@parlajs/core';

import type { Rich } from './rich.ts';

/* Core's types with rich text as `Rich`. */
export type Parla = CoreParla<Rich>;
export type ParlaOptions = CoreParlaOptions<Rich>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, Rich>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, Rich>;

// `<Rich>` renders the snippet; no `wrapRich`, as core's array of parts is a `Rich` already.
const wrapTag: WrapTag<Rich> = (snippet, children) => ({ snippet, children });

/** `createParla` from `@parlajs/core`, with rich text as `Rich` and each tag a snippet. */
export const createParla = (options: ParlaOptions): Parla =>
  createCoreParla<Rich>({ wrapTag, ...options });
