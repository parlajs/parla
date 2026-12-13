import type { Namespace } from './namespace.ts';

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
