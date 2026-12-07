import type { Namespace } from '@parlajs/core';

import { useParlaInstance } from './provider.ts';
import type { Loaded } from './server.ts';

/**
 * Messages for the namespaces, keyed by namespace. Suspends until they load for the current
 * locale; loaded ones never suspend, and neither does a locale switch: `switchLocale` loads first.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> } {
  const parla = useParlaInstance();
  const t = parla.loaded(namespaces);
  if (t) {
    return { t };
  }
  // Thrown, not `use`d: after a `use`, React warns unless the next render calls one too.
  const promise = parla.load(namespaces) as Promise<Loaded<L>> & {
    status?: string;
    value?: Loaded<L>;
    reason?: unknown;
  };
  // Settled already, as another instance of the catalog downloaded it.
  if (promise.status === 'fulfilled' && promise.value) {
    return { t: promise.value };
  }
  throw promise.status === 'rejected' ? promise.reason : promise;
}
