import type { Namespace } from '@parlajs/core';
import { use } from 'react';

import { useParlaInstance } from './provider.ts';
import type { Loaded } from './server.ts';

// React warns unless the render after a suspension calls `use` again.
const suspended = new Set<Promise<unknown>>();

// A failed load renders no `t` to delete it.
async function forgetIfRejected(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch {
    suspended.delete(promise);
  }
}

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
  if (t !== undefined && suspended.size === 0) {
    return { t };
  }
  const promise = parla.load(namespaces);
  if (t === undefined) {
    if (!suspended.has(promise)) {
      suspended.add(promise);
      void forgetIfRejected(promise);
    }
  } else if (suspended.has(promise)) {
    // Not at once: siblings that suspended on it render next.
    queueMicrotask(() => {
      suspended.delete(promise);
    });
  } else {
    return { t };
  }
  return { t: use(promise) };
}
