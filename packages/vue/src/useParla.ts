import type { Namespace } from '@parlajs/core';
import { follow, loadedIn } from '@parlajs/core/adapter';
import { computed, getCurrentScope, onScopeDispose } from 'vue';

import { useInstance } from './install.ts';
import type { Loaded } from './parla.ts';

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
  // Retained while its component or store lives, so a switch loads them.
  if (getCurrentScope()) {
    onScopeDispose(parla.value.retain(namespaces));
  }
  const t = computed(current);
  return { t: follow(namespaces, () => t.value) };
}
