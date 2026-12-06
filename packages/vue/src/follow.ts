import { parlaMessage } from '@parlajs/core';
import type { Locale, Namespace } from '@parlajs/core';

import type { Loaded, Parla } from './parla.ts';

/** A `t` whose namespaces are read from `current` on use, so one object follows the locale. */
export function follow<T>(namespaces: ReadonlyArray<Namespace>, current: () => T): T {
  const t = {};
  for (const { name } of namespaces) {
    Object.defineProperty(t, name, {
      enumerable: true,
      get: () => (current() as Record<string, unknown>)[name],
    });
  }
  return t as T;
}

/** `t` in `locale`, or a Parla error naming the namespaces nothing loaded for it. */
export function loadedIn<const L extends ReadonlyArray<Namespace>>(
  parla: Parla,
  { namespaces, locale }: { readonly namespaces: L; readonly locale: Locale },
): Loaded<L> {
  const t = parla.loaded(namespaces, locale);
  if (t) {
    return t;
  }
  const missing = namespaces
    .filter((namespace) => !parla.loaded([namespace], locale))
    .map(({ name }) => `"${name}"`);
  const [verb, pronoun] = missing.length === 1 ? ['is', 'it'] : ['are', 'them'];
  throw new Error(
    parlaMessage(
      `${missing.join(', ')} ${verb} not loaded for "${locale}": load ${pronoun} in the route's loader, or in a <ParlaLoad> above this component`,
    ),
  );
}
