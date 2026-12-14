import type { Component, Snippet } from 'svelte';

import RichComponent from './Rich.svelte';

/** Svelte has no element values: rich text is data, which the `Rich` component renders. */
// oxlint-disable-next-line no-redeclare -- a type and a value share the name
export type Rich =
  | string
  | ReadonlyArray<Rich>
  | { readonly snippet: Snippet<[Snippet]>; readonly children: Rich };

declare module '@parlajs/core' {
  interface TagRegistry {
    /** A tag takes a snippet, which renders its children from a snippet too. */
    readonly svelte: { readonly node: Rich; readonly tag: Snippet<[Snippet]> };
  }
}

/** Renders rich text: `<Rich value={t.checkout.terms({ link })} />`. */
// Typed here, as a `.svelte` import has no types under `nodenext`.
export const Rich: Component<{ readonly value: Rich }> = RichComponent;
