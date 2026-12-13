import type { Namespace } from '@parlajs/core';
import { follow, loadedIn } from '@parlajs/core/adapter';
import { computed, getCurrentScope, watchEffect } from 'vue';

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
  // Retained by a watcher, which a server stops at once: it never disposes the scope.
  if (getCurrentScope()) {
    // Read once: each notification would retain again, ending what a route's loader kept.
    const instance = parla.value;
    watchEffect((onCleanup) => {
      onCleanup(instance.retain(namespaces));
    });
  }
  const t = computed(current);
  return { t: follow(namespaces, () => t.value) };
}
