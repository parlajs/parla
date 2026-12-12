import type { Locale } from './catalog.ts';
import { namespaceIds } from './ids.ts';
import type { Parla, ParlaOptions } from './instance.ts';
import { parlaMessage } from './message.ts';
import { again, remember } from './reads.ts';
import type { Reads, Settled } from './reads.ts';
import { accessorIn, sharedBy, sharedIn } from './shared.ts';

// Raised with every change to what generated code calls; `catalogModule` in the compiler writes it.
const FORMAT = 1;

type Resolved = ReadonlyArray<[name: string, id: number]>;
type Mutable<Node> = { -readonly [K in keyof Parla<Node>]: Parla<Node>[K] };
type Status = Partial<Pick<Parla, 'locale' | 'pending' | 'error'>>;

const made = new WeakSet<object>();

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

/** Rich text is a `string` unless `wrapRich` says otherwise: every part is then text. */
export function createParla<Node = string>(options: ParlaOptions<Node>): Parla<Node> {
  const { locales, sourceLocale, format } = options.catalog;
  if (format !== FORMAT) {
    throw new Error(
      parlaMessage(`catalog.js needs another @parlajs/${format > FORMAT ? 'core' : 'compiler'}`),
    );
  }
  const { resolve: resolveList, loaderOf } = namespaceIds(locales);
  const listeners = new Set<() => void>();
  const perLocale = sharedBy(options);
  const translations = new Map<string, Promise<object>>();
  const reads = new Map<string, Reads>();
  const loaded = new Set<number>();
  // Ends the running switch.
  let replace: (() => void) | undefined;

  const known = (locale: Locale): Locale => {
    if (!locales.includes(locale)) {
      throw new Error(parlaMessage(`unknown locale "${locale}". Known: ${locales.join(', ')}`));
    }
    return locale;
  };

  // What `t` holds: each namespace's accessor, by name.
  const valuesOf = (list: Resolved, locale: string): object =>
    Object.fromEntries(
      list.map(([name, id]) => [name, perLocale.get(locale)?.values.get(loaderOf(id, locale))]),
    );

  const isLoaded = (id: number, locale: string): boolean =>
    perLocale.get(locale)?.values.has(loaderOf(id, locale)) === true;

  // oxlint-disable-next-line typescript/promise-function-async -- `async` would add microtasks
  const accessor = (id: number, locale: string): Promise<void> => {
    let shared = perLocale.get(locale);
    if (!shared) {
      shared = sharedIn(locale, options);
      perLocale.set(locale, shared);
    }
    return accessorIn(shared, loaderOf(id, locale));
  };

  const fetchTranslations = async (
    list: Resolved,
    { locale, key }: { locale: string; key: string },
  ): Promise<object> => {
    try {
      await Promise.all(list.map(async ([, id]) => accessor(id, locale)));
      const value = valuesOf(list, locale);
      void Object.assign(translations.get(key) as object, { status: 'fulfilled', value });
      for (const [, id] of list) {
        loaded.add(id);
      }
      return value;
    } catch (error) {
      // A switch loads what did load: one that never did would fail every switch after it.
      for (const [, id] of list) {
        if (!locales.some((l) => isLoaded(id, l))) {
          loaded.delete(id);
        }
      }
      void Object.assign(translations.get(key) as object, { status: 'rejected', reason: error });
      // Forgotten at once, so the next `load` tries again.
      translations.delete(key);
      throw error;
    }
  };

  const load = (list: Resolved, locale: Locale): Settled => {
    const key = `${locale}\u0000${list.map(([, id]) => id).join('\u0000')}`;
    let promise = translations.get(key);
    if (!promise) {
      for (const [, id] of list) {
        loaded.add(id);
      }
      if (list.every(([, id]) => isLoaded(id, locale))) {
        // Loaded already, e.g. by `switchLocale`: fulfilled from the start, so a switch never suspends.
        const value = valuesOf(list, locale);
        promise = Object.assign(Promise.resolve(value), { status: 'fulfilled', value });
      } else {
        promise = fetchTranslations(list, { locale, key });
      }
      translations.set(key, promise);
    }
    return promise;
  };

  // Before the namespaces settle, `load` would download them; after, it builds `t` from what settled.
  const settled = (list: Resolved, locale: Locale): boolean =>
    list.every(([, id]) => loaded.has(id) && isLoaded(id, locale));

  // Every namespace loaded so far that `locale` still lacks.
  const missingIn = (locale: Locale): Array<number> =>
    [...loaded].filter((id) => !isLoaded(id, locale));

  const notify = (): void => {
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        // Reported as an event listener's is, so the others still run and the switch stands.
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  };

  // Not a getter: V8 keeps an object that has one, and all it closes over, until a full collection.
  const parla: Mutable<Node> = {
    locale: known(options.locale ?? sourceLocale),
    locales,
    pending: false,
    error: undefined,
    load(list, locale = parla.locale) {
      let promise = again(reads.get(locale), list);
      if (!promise) {
        promise = load(resolveList(list), known(locale));
        remember(reads, { list, locale, promise });
      }
      return promise as never;
    },
    loaded(list, locale = parla.locale) {
      const promise =
        again(reads.get(locale), list) ??
        (settled(resolveList(list), known(locale))
          ? (parla.load(list, locale) as Settled)
          : undefined);
      return promise?.value as never;
    },
    async switchLocale(locale) {
      known(locale);
      replace?.();
      const replaced = new Promise<false>((resolve) => {
        replace = (): void => {
          resolve(false);
        };
      });
      const self = replace;
      const current = (): boolean => replace === self;
      // Only the last switch reports, and only a change, as listeners re-render.
      const report = ({ locale: next = parla.locale, pending = false, error }: Status): void => {
        if (
          current() &&
          (next !== parla.locale || pending !== parla.pending || error !== parla.error)
        ) {
          parla.locale = next;
          parla.pending = pending;
          parla.error = error;
          notify();
        }
      };
      // Listeners never run inside the caller's own render.
      await Promise.resolve();
      let missing = missingIn(locale);
      try {
        while (current() && missing.length > 0) {
          report({ pending: true });
          // oxlint-disable-next-line no-await-in-loop -- a load meanwhile adds to what is missing
          await Promise.race([
            Promise.all(missing.map(async (id) => accessor(id, locale))),
            replaced,
          ]);
          // In the same microtask as the switch: a load between the two would be missing after it.
          missing = missingIn(locale);
        }
      } catch (error) {
        report({ error });
        if (current()) {
          throw error;
        }
      }
      report({ locale });
      return current();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  made.add(parla);
  return parla;
}
