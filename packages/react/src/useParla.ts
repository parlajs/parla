import type { Namespace } from '@parlajs/core';
import { useEffect } from 'react';

import { failureOf, watch } from './failures.ts';
import { useParlaInstance } from './provider.ts';
import type { Loaded, Parla } from './server.ts';

// Thrown, not `use`d: after a `use`, React warns unless the next render calls one too.
function read<const L extends ReadonlyArray<Namespace>>(parla: Parla, namespaces: L): Loaded<L> {
  const { locale } = parla;
  const failure = failureOf(parla, { namespaces, locale });
  if (failure) {
    throw failure.reason;
  }
  const promise = parla.load(namespaces) as Promise<Loaded<L>> & { value?: Loaded<L> };
  // Settled already, as another instance of the catalog downloaded it.
  if (promise.value) {
    return promise.value;
  }
  watch(parla, { namespaces, locale, promise });
  // oxlint-disable-next-line typescript/only-throw-error -- Suspense waits for a thrown promise
  throw promise;
}

/**
 * Messages for the namespaces, keyed by namespace. Suspends until they load for the current
 * locale; loaded ones never suspend, and neither does a locale switch: `switchLocale` loads first.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> } {
  const parla = useParlaInstance();
  const t = parla.loaded(namespaces) ?? read(parla, namespaces);
  // Retained while shown, so a switch loads them; `t` is one per list and locale.
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- a new array each render, the same `t`
  useEffect(() => parla.retain(namespaces), [parla, t]);
  return { t };
}
