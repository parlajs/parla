import { createParla as createCoreParla } from '@parlajs/core';
import type {
  Loaded as CoreLoaded,
  Namespace,
  Parla as CoreParla,
  ParlaOptions as CoreParlaOptions,
  Translations as CoreTranslations,
} from '@parlajs/core';
import type { App, VNodeChild } from 'vue';

import { install } from './install.ts';

/* Core's types with rich text as a Vue `VNodeChild`. */
export type Parla = CoreParla<VNodeChild> & {
  /** Provides the instance to the app's components: `app.use(parla)`. */
  readonly install: (app: App) => void;
};
export type ParlaOptions = CoreParlaOptions<VNodeChild>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, VNodeChild>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, VNodeChild>;

/** `createParla` from `@parlajs/core`, with rich text as Vue vnodes, and a Vue plugin. */
export function createParla(options: ParlaOptions): Parla {
  // No `wrapRich`: core's array of parts is a `VNodeChild` already.
  const parla: Parla = Object.assign(createCoreParla<VNodeChild>(options), {
    install: (app: App): void => {
      install(app, parla);
    },
  });
  return parla;
}
