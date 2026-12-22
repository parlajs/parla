import type { Namespace } from '@parlajs/core';
import { loadShown } from '@parlajs/core/adapter';
import { createElement, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import { useParlaInstance } from './provider.ts';
import { useParla } from './useParla.ts';

interface LoadProps {
  namespaces: ReadonlyArray<Namespace>;
  fallback?: ReactNode;
  children?: ReactNode;
}

const noop = (): void => {
  // nothing to do
};
const never = (): (() => void) => noop;

/** Whether this renders on a server, or hydrates what one rendered. */
function useServerRender(): boolean {
  return useSyncExternalStore(
    never,
    () => false,
    () => true,
  );
}

function Loaded({ namespaces, children }: LoadProps): ReactNode {
  useParla(namespaces);
  return children;
}

/**
 * Shows the fallback itself until the first load ends, as React holds what a `<Suspense>` reveals until
 * its fallback has shown for 300 ms. It suspends only where React must keep what is there: a server's
 * HTML, and children already shown, whose state a fallback in their place would drop.
 */
function Gate({ namespaces, fallback, children }: LoadProps): ReactNode {
  const parla = useParlaInstance();
  const isServer = useServerRender();
  const [isShown, setIsShown] = useState(false);
  const [failure, setFailure] = useState<{ readonly reason: unknown }>();
  const load =
    isShown || isServer || failure
      ? undefined
      : loadShown(parla, { namespaces, locale: parla.locale });
  const pending = load?.value ? undefined : load;

  if (load?.value) {
    setIsShown(true);
  }
  // A render React drops runs no effect to handle a failure.
  // oxlint-disable-next-line promise/prefer-await-to-then -- `await` would need a function and a `try`
  void pending?.catch(noop);

  useEffect(() => {
    let isCurrent = true;
    const wait = async (): Promise<void> => {
      try {
        await pending;
        // Not loaded after a switch meanwhile, whose render waits for its own locale.
        if (isCurrent && pending && parla.loaded(namespaces)) {
          setIsShown(true);
        }
      } catch (error) {
        if (isCurrent) {
          setFailure({ reason: error });
        }
      }
    };
    void wait();
    return (): void => {
      isCurrent = false;
    };
  }, [parla, namespaces, pending]);

  if (failure) {
    throw failure.reason;
  }
  return pending ? fallback : createElement(Loaded, { namespaces }, children);
}

/**
 * Loads the namespaces, all at once, showing `fallback` meanwhile, for a part of a page that no route
 * loads. A locale switch never shows it again, as `switchLocale` loads first.
 */
export function ParlaLoad({ namespaces, fallback, children }: LoadProps): ReactNode {
  return createElement(
    Suspense,
    { fallback },
    createElement(Gate, { namespaces, fallback }, children),
  );
}
