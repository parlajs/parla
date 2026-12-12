import type { Locale, Namespace } from '@parlajs/core';

import type { Parla } from './server.ts';

interface Read {
  readonly namespaces: ReadonlyArray<Namespace>;
  readonly locale: Locale;
}

interface Failure extends Read {
  readonly reason: unknown;
  // When it failed, then when a render last read it.
  at: number;
}

// Longer than a render pass takes between two reads of one failure.
const RETRY_MS = 1000;

const failed = new WeakMap<Parla, Set<Failure>>();
const watched = new WeakSet<Promise<unknown>>();

const same = (failure: Read, { namespaces, locale }: Read): boolean =>
  failure.locale === locale &&
  failure.namespaces.length === namespaces.length &&
  failure.namespaces.every((ns) => namespaces.includes(ns));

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
 * Why the namespaces failed to load, until a second passes without a render reading it: React gives
 * a retry new state, as a new mount, and may spread the renders of one pass over many tasks.
 */
export function failureOf(parla: Parla, read: Read): Failure | undefined {
  const failures = failed.get(parla);
  const now = Date.now();
  for (const failure of failures ?? []) {
    if (now - failure.at > RETRY_MS) {
      failures?.delete(failure);
    } else if (same(failure, read)) {
      failure.at = now;
      return failure;
    }
  }
  return undefined;
}
