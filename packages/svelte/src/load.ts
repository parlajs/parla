import type { Namespace } from '@parlajs/core';
import type { Component, Snippet } from 'svelte';

import ParlaLoadComponent from './ParlaLoad.svelte';

/**
 * Loads the namespaces, all at once, rendering `pending` meanwhile, and on a server: load in a route
 * to render them there. A failure reaches the nearest `<svelte:boundary>`; a locale switch never shows
 * `pending` again, as `switchLocale` loads first.
 */
// Typed here, as a `.svelte` import has no types under `nodenext`.
export const ParlaLoad: Component<{
  readonly namespaces: ReadonlyArray<Namespace>;
  readonly children?: Snippet;
  readonly pending?: Snippet;
}> = ParlaLoadComponent;
