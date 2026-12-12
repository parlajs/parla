import type { Locale, Namespace } from '@parlajs/core';

import type { Parla } from './server.ts';

interface Read {
  readonly namespaces: ReadonlyArray<Namespace>;
  readonly locale: Locale;
}

interface Failure extends Read {
  readonly reason: unknown;
  readonly at: number;
}

// React retries within milliseconds of a settled promise: a read later than this is another mount's.
const RETRY_MS = 1000;

const failed = new WeakMap<Parla, Set<Failure>>();
const watched = new WeakSet<Promise<unknown>>();

/** Keeps why `promise` failed, for React's retry: core forgets it at once. */
export function watch(parla: Parla, read: Read & { readonly promise: Promise<unknown> }): void {
  const { namespaces, locale, promise } = read;
  if (!watched.has(promise)) {
    watched.add(promise);
    // oxlint-disable-next-line promise/prefer-await-to-then -- `await` would need a function and a `try`
    void promise.catch((error: unknown) => {
      let failures = failed.get(parla);
      if (!failures) {
        failures = new Set();
        failed.set(parla, failures);
      }
      failures.add({ namespaces, locale, reason: error, at: Date.now() });
    });
  }
}

/**
 * Why the namespaces failed to load, for React's retry and the renders of its task: React renders
 * twice after an error, and a later mount or a reset boundary's render must load again.
 */
export function failureOf(parla: Parla, { namespaces, locale }: Read): Failure | undefined {
  const failures = failed.get(parla);
  for (const failure of failures ?? []) {
    if (Date.now() - failure.at > RETRY_MS) {
      failures?.delete(failure);
    } else if (
      failure.locale === locale &&
      failure.namespaces.length === namespaces.length &&
      failure.namespaces.every((ns) => namespaces.includes(ns))
    ) {
      queueMicrotask(() => {
        failures?.delete(failure);
      });
      return failure;
    }
  }
  return undefined;
}
