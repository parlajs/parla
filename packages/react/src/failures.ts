import type { Locale, Namespace } from '@parlajs/core';

import type { Parla } from './server.ts';

interface Failure {
  readonly namespaces: ReadonlyArray<Namespace>;
  readonly locale: Locale;
  readonly reason: unknown;
}

interface Read {
  readonly namespaces: ReadonlyArray<Namespace>;
  readonly locale: Locale;
}

const failed = new WeakMap<Parla, Set<Failure>>();
const watched = new WeakSet<Promise<unknown>>();

const covers = (a: ReadonlyArray<Namespace>, b: ReadonlyArray<Namespace>): boolean =>
  a.every((ns) => b.includes(ns));

/** Keeps why `promise` failed: core forgets it, and React renders again once it settles. */
export function watch(parla: Parla, read: Read & { readonly promise: Promise<unknown> }): void {
  const { namespaces, locale, promise } = read;
  if (!watched.has(promise)) {
    watched.add(promise);
    void (async (): Promise<void> => {
      try {
        await promise;
      } catch (error) {
        let failures = failed.get(parla);
        if (!failures) {
          failures = new Set();
          failed.set(parla, failures);
        }
        failures.add({ namespaces, locale, reason: error });
      }
    })();
  }
}

/**
 * Why the namespaces last failed to load, for the renders of this task only: React renders twice
 * after an error, and a reset boundary's render must load again.
 */
export function failureOf(parla: Parla, { namespaces, locale }: Read): Failure | undefined {
  const failures = failed.get(parla) ?? new Set<Failure>();
  for (const failure of failures) {
    if (
      failure.locale === locale &&
      covers(failure.namespaces, namespaces) &&
      covers(namespaces, failure.namespaces)
    ) {
      queueMicrotask(() => {
        failures.delete(failure);
      });
      return failure;
    }
  }
  return undefined;
}
