import type { Locale } from './catalog.ts';
import type { Parla } from './instance.ts';
import { parlaMessage } from './message.ts';
import type { Loaded, Namespace } from './namespace.ts';
import type { Settled } from './reads.ts';

/** Each instance this copy made. */
export const made = new WeakSet<object>();

/**
 * Where an instance keeps its `load` that keeps nothing for switches. Not in `made`: V8 frees a
 * WeakMap entry whose value closes over its key only in a full collection.
 */
export const shown = Symbol('loadShown');

type Shown = Parla<unknown> & {
  readonly [shown]?: (list: ReadonlyArray<Namespace>, locale: Locale) => Settled;
};

/**
 * Warns, once, when `parla` was made by another copy of this package: an adapter calls it with the
 * instance it is handed. Next.js loads two copies on purpose, each making its own instances.
 */
export function checkInstance(parla: object): void {
  if (!made.has(parla)) {
    made.add(parla);
    // oxlint-disable-next-line no-console -- the app works, with two copies to bundle and keep in step
    console.warn(parlaMessage('this instance comes from another copy of @parlajs/core: dedupe it'));
  }
}

/**
 * `parla.load` for a component, which retains what it shows: a switch loads them only meanwhile, so
 * one that suspends and is removed leaves nothing behind.
 */
// oxlint-disable-next-line typescript/promise-function-async -- `async` would hide `status` and `value`
export function loadShown<Node, const L extends ReadonlyArray<Namespace>>(
  parla: Parla<Node>,
  { namespaces, locale = parla.locale }: { readonly namespaces: L; readonly locale?: Locale },
): Promise<Loaded<L, Node>> {
  // Another copy's instance keeps them, as its `load` does.
  return ((parla as Shown)[shown]?.(namespaces, locale) ?? parla.load(namespaces, locale)) as never;
}
