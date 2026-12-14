import type { Namespace } from '@parlajs/core';
import { follow, loadedShown, loadShown } from '@parlajs/core/adapter';
import { createEffect, createMemo, untrack } from 'solid-js';

import type { Loaded } from './parla.ts';
import { useSource } from './provider.ts';

async function settled(promise: Promise<unknown>): Promise<boolean> {
  await promise;
  return true;
}

/**
 * Messages for the namespaces, keyed by namespace. Reading `t.ns` waits, in the nearest `<Loading>`,
 * until they load for the current locale; loaded ones never wait, and neither does a locale switch.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> } {
  const source = useSource();
  // Before the memos: hydration runs those it adopts with a fake `Promise`, which core would cache.
  untrack(() => {
    const { parla, locale } = source();
    void loadShown(parla, { namespaces, locale: locale() });
  });
  // Solid serializes what an async memo resolves to: a flag, as it cannot serialize `t`'s functions.
  const ready = createMemo((): boolean | Promise<boolean> => {
    const { parla, locale } = source();
    const t = loadedShown(parla, { namespaces, locale: locale() });
    return t ? true : settled(loadShown(parla, { namespaces, locale: locale() }));
  });
  const t = createMemo((): Loaded<L> | Promise<Loaded<L>> => {
    const { parla, locale } = source();
    ready();
    return (
      loadedShown(parla, { namespaces, locale: locale() }) ??
      loadShown(parla, { namespaces, locale: locale() })
    );
  });
  // Retained while shown, so a switch loads them.
  createEffect(
    () => source().parla,
    (parla) => parla.retain(namespaces),
  );
  return { t: follow(namespaces, t) };
}
