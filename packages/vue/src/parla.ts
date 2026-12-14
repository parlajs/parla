import type {
  Loaded as CoreLoaded,
  Namespace,
  Parla as CoreParla,
  ParlaOptions as CoreParlaOptions,
  Translations as CoreTranslations,
} from '@parlajs/core';
import { createParlaWith } from '@parlajs/core/adapter';
import type { WrapTag } from '@parlajs/core/adapter';
import { h } from 'vue';
import type { App, Component, VNodeChild } from 'vue';

import { install } from './install.ts';

type Callback = (children: VNodeChild) => VNodeChild;
// No functional component: a tag calls it as a callback, and it would leave `children` untyped.
type Tag = Callback | Exclude<Component, (...args: never) => unknown>;

declare module '@parlajs/core' {
  interface TagRegistry {
    /** A tag takes a callback, or a component whose default slot gets the children. */
    readonly vue: { readonly node: VNodeChild; readonly tag: Tag };
  }
}

/* Core's types with rich text as a Vue `VNodeChild`. */
export type Parla = CoreParla<VNodeChild> & {
  /** Provides the instance to the app's components: `app.use(parla)`. */
  readonly install: (app: App) => void;
};
export type ParlaOptions = CoreParlaOptions<VNodeChild>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, VNodeChild>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, VNodeChild>;

const wrapTag: WrapTag<VNodeChild> = (tag, children) =>
  typeof tag === 'function'
    ? (tag as Callback)(children)
    : h(tag, null, { default: () => children });

/** `createParla` from `@parlajs/core`, with rich text as Vue vnodes, and a Vue plugin. */
export function createParla(options: ParlaOptions): Parla {
  // No `wrapRich`: core's array of parts is a `VNodeChild` already.
  const parla: Parla = Object.assign(createParlaWith<VNodeChild>(options, { wrapTag }), {
    install: (app: App): void => {
      install(app, parla);
    },
  });
  return parla;
}
