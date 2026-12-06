import type { Namespace } from '@parlajs/core';
import { computed } from 'vue';

import { follow, loadedIn } from './follow.ts';
import type { Loaded } from './parla.ts';
import { useInstance } from './provider.ts';

/**
 * Messages for the namespaces, keyed by namespace, following the locale. They must be loaded already,
 * by a route's loader or a `<ParlaLoad>` above: otherwise it throws, naming them.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> } {
  const parla = useInstance();
  const current = (): Loaded<L> =>
    loadedIn(parla.value, { namespaces, locale: parla.value.locale });
  // Throws in `setup`, rather than at the first message.
  current();
  const t = computed(current);
  return { t: follow(namespaces, () => t.value) };
}
