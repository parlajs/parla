import type { Component, Snippet } from 'svelte';

import type { Parla } from './parla.ts';
import ParlaProviderComponent from './ParlaProvider.svelte';

/** Provides the instance to its children, the same for life: `<ParlaProvider {parla}>`. */
// Typed here, as a `.svelte` import has no types under `nodenext`.
export const ParlaProvider: Component<{ readonly parla: Parla; readonly children?: Snippet }> =
  ParlaProviderComponent;
