import type { Locale, Namespace } from '@parlajs/core';

import { useSource } from './context.ts';
import { follow } from './follow.ts';
import type { Loaded } from './parla.ts';

/**
 * Messages for the namespaces, keyed by namespace: `const { t } = await useParla([ns])` waits in the
 * nearest `<svelte:boundary>` until they load. Needs Svelte's `experimental.async`.
 */
export async function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): Promise<{ readonly t: Loaded<L> }> {
  const source = useSource();
  await source.parla.load(namespaces, source.locale);
  let locale: Locale | undefined;
  let t: Loaded<L> | undefined;
  return {
    // A switch loads them first, so the locale on screen has them.
    t: follow(namespaces, () => {
      if (source.locale !== locale) {
        ({ locale } = source);
        t = source.parla.loaded(namespaces, locale);
      }
      return t as Loaded<L>;
    }),
  };
}
