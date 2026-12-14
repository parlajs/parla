import type { Locale } from './catalog.ts';
import type { Parla } from './instance.ts';
import { parlaMessage } from './message.ts';
import type { Loaded, Namespace } from './namespace.ts';
import type { Settled } from './reads.ts';

/** The instance's load that keeps nothing for switches. */
export const shown = Symbol('loadShown');

/** The instance's `loaded` in a locale it may not show yet. */
export const peek = Symbol('loadedShown');

/** `load`'s promise: with `status` and `value` once settled, so an adapter renders without waiting. */
export type Settling<T> = Promise<T> & { status?: string; value?: T };

/** The locales adapters show while their framework holds a switch back. */
export const screen = Symbol('screen');

/** One entry per `showing`, so one adapter's stop leaves another's locale in place. */
export type Screen = Set<readonly [Locale]>;

const warned = new WeakSet<object>();

type Shown = Parla<unknown> & {
  readonly [shown]?: (list: ReadonlyArray<Namespace>, locale: Locale) => Settled;
  readonly [peek]?: (list: ReadonlyArray<Namespace>, locale: Locale) => object | undefined;
  [screen]?: Screen;
};

/**
 * Warns, once, when `parla` was made by another copy of this package: an adapter calls it with the
 * instance it is handed. Next.js loads two copies on purpose, each making its own instances.
 */
export function checkInstance(parla: object): void {
  if (!(shown in parla) && !warned.has(parla)) {
    warned.add(parla);
    // oxlint-disable-next-line no-console -- the app works, with two copies to bundle and keep in step
    console.warn(parlaMessage('this instance comes from another copy of @parlajs/core: dedupe it'));
  }
}

/**
 * `parla.load` for a component, which retains what it shows: a switch loads them only meanwhile, so
 * one that suspends and is removed leaves nothing behind. `locale` is the one on screen, where the
 * framework may hold a switch back. The same list returns the same promise.
 */
export function loadShown<Node, const L extends ReadonlyArray<Namespace>>(
  parla: Parla<Node>,
  { namespaces, locale = parla.locale }: { readonly namespaces: L; readonly locale?: Locale },
): Settling<Loaded<L, Node>> {
  // Another copy's instance keeps them, as its `load` does.
  return ((parla as Shown)[shown]?.(namespaces, locale) ?? parla.load(namespaces)) as never;
}

/** `parla.loaded` in the locale on screen, where the framework may hold a switch back. */
export function loadedShown<Node, const L extends ReadonlyArray<Namespace>>(
  parla: Parla<Node>,
  { namespaces, locale }: { readonly namespaces: L; readonly locale: Locale },
): Loaded<L, Node> | undefined {
  const read = (parla as Shown)[peek];
  // Another copy's instance reads its current locale.
  return (read ? read(namespaces, locale) : parla.loaded(namespaces)) as never;
}

/**
 * Has `parla.load` also load `locale`, which the framework shows while it may hold a
 * switch back: a route's page may mount there. Returns the function that stops it.
 */
export function showing(parla: Parla<unknown>, locale: Locale): () => void {
  const entry = [locale] as const;
  const instance: Shown = parla;
  instance[screen] ??= new Set();
  const all = instance[screen];
  all.add(entry);
  return () => {
    all.delete(entry);
  };
}
