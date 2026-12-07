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
  // Thrown, not `use`d: React would warn unless the render after called `use` too, which stops
  // a synchronous `act`. Core marks the promise as React's `use` reads it.
  const promise = parla.load(namespaces) as Promise<unknown> & {
    status?: string;
    reason?: unknown;
  };
  throw promise.status === 'rejected' ? promise.reason : promise;
}
