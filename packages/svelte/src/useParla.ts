import type { Locale, Namespace } from '@parlajs/core';
import { follow, loadedIn } from '@parlajs/core/adapter';
import { onMount } from 'svelte';

import { useSource } from './context.ts';
import type { Loaded } from './parla.ts';

/**
 * Messages for the namespaces, keyed by namespace, following the locale on screen. They must be loaded
 * already, by a route's `load` or a `<ParlaLoad>` above: otherwise it throws, naming them.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> } {
  const source = useSource();
  let locale: Locale | undefined;
  let t: Loaded<L> | undefined;
  const current = (): Loaded<L> => {
    if (source.locale !== locale) {
      t = loadedIn(source.parla, { namespaces, locale: source.locale });
      ({ locale } = source);
    }
    return t as Loaded<L>;
  };
  // Throws while the component starts, rather than at the first message.
  current();
  // Retained while its component lives, so a switch loads them.
  onMount(() => source.parla.retain(namespaces));
  return { t: follow(namespaces, current) };
}
