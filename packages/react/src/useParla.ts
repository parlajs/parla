import type { Namespace } from '@parlajs/core';
import { use } from 'react';

import { useParlaInstance } from './provider.ts';
import type { Loaded } from './server.ts';

// React checks only the render that last suspended: the next one of it must call `use` too.
let suspended: Promise<object> | undefined;

/**
 * Messages for the namespaces, keyed by namespace. Suspends until they load for the current
 * locale; loaded ones never suspend, and neither does a locale switch: `switchLocale` loads first.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> } {
  const parla = useParlaInstance();
  const t = parla.loaded(namespaces);
  // No `use` once loaded: in a synchronous `act`, it stops React before updates from effects.
  if (t && !suspended) {
    return { t };
  }
  const promise = parla.load(namespaces);
  if (!t) {
    // oxlint-disable-next-line react/globals -- mirrors React's own record of the last suspension
    suspended = promise;
  } else if (promise === suspended) {
    // Not at once: siblings that suspended on it render next.
    queueMicrotask(() => {
      if (suspended === promise) {
        // oxlint-disable-next-line react/globals -- in a microtask, not in render
        suspended = undefined;
      }
    });
  } else {
    return { t };
  }
  return { t: use(promise) };
}
