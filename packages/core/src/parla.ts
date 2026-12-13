import type { Locale } from './catalog.ts';
import { namespaceIds } from './ids.ts';
import type { Parla, ParlaOptions } from './instance.ts';
import { shown } from './instances.ts';
import { parlaMessage } from './message.ts';
import type { Namespace } from './namespace.ts';
import { again, remember } from './reads.ts';
import type { Reads, Settled } from './reads.ts';
import { accessorIn, sharedBy, sharedIn } from './shared.ts';

// Raised with every change to what generated code calls; `catalogModule` in the compiler writes it.
const FORMAT = 1;

type Resolved = ReadonlyArray<[name: string, id: number]>;
type Mutable<Node> = { -readonly [K in keyof Parla<Node>]: Parla<Node>[K] };
type Status = Partial<Pick<Parla, 'locale' | 'pending' | 'error'>>;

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
  // What `loaded` may return: what this instance loaded or retained.
  const asked = new Set<number>();
  // What switches load: what is retained, by count, and what `load` loaded since its last retain.
  const held = new Map<number, number>();
  const loose = new Set<number>();
  let switches = 0;
  // Ends the running switch's wait, so it stops or recomputes what is missing.
  let wake: (() => void) | undefined;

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

  const loadedOnce = (id: number): boolean => locales.some((l) => isLoaded(id, l));

  // Each locale's download of `id`, running or done: a failed one is forgotten.
  const downloads = (id: number): Array<Promise<void>> =>
    locales.flatMap(
      (l): Promise<void> | [] => perLocale.get(l)?.accessors.get(loaderOf(id, l)) ?? [],
    );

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
      await Promise.all(
        list.map(async ([, id]) => {
          try {
            await accessor(id, locale);
          } catch (error) {
            // A switch loads what did load or still may: one that never did would fail every switch after it.
            if (!held.has(id) && downloads(id).length === 0) {
              asked.delete(id);
              loose.delete(id);
            }
            throw error;
          }
        }),
      );
      const value = valuesOf(list, locale);
      void Object.assign(translations.get(key) as object, { status: 'fulfilled', value });
      return value;
    } catch (error) {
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
        asked.add(id);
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
    list.every(([, id]) => asked.has(id) && isLoaded(id, locale));

  // What a switch to `locale` must load first, but what failed it without ever loading.
  const missingIn = (locale: Locale, failed: Set<number>): Array<number> =>
    [...loose, ...held.keys()].filter((id) => !isLoaded(id, locale) && !failed.has(id));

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

  // `load`'s keeps the list for switches: each resolves it once.
  const reader =
    (keep: boolean) =>
    (list: ReadonlyArray<Namespace>, locale: Locale): Settled => {
      let promise = again(reads.get(locale), list);
      if (!promise || keep) {
        const resolved = resolveList(list);
        known(locale);
        if (keep) {
          for (const [, id] of resolved) {
            loose.add(id);
          }
        }
        if (!promise) {
          promise = load(resolved, locale);
          remember(reads, { list, locale, promise });
        }
      }
      return promise;
    };
  const readOrLoad = reader(false);
  const loadKept = reader(true);

  // Not a getter: V8 keeps an object that has one, and all it closes over, until a full collection.
  const parla: Mutable<Node> & { readonly [shown]: typeof readOrLoad } = {
    [shown]: readOrLoad,
    locale: known(options.locale ?? sourceLocale),
    locales,
    pending: false,
    error: undefined,
    load(list, locale = parla.locale) {
      // Kept for switches until a later `retain` of them is released: a route's loader loads for a component.
      return loadKept(list, locale) as never;
    },
    loaded(list, locale = parla.locale) {
      const promise =
        again(reads.get(locale), list) ??
        (settled(resolveList(list), known(locale)) ? readOrLoad(list, locale) : undefined);
      return promise?.value as never;
    },
    retain(list) {
      const retained = resolveList(list).map(([, id]) => id);
      for (const id of retained) {
        asked.add(id);
        // Its release ends what an earlier `load` kept.
        loose.delete(id);
        held.set(id, (held.get(id) ?? 0) + 1);
      }
      return () => {
        // Emptied, so a second call releases nothing.
        for (const id of retained.splice(0)) {
          const count = (held.get(id) as number) - 1;
          if (count > 0) {
            held.set(id, count);
          } else {
            held.delete(id);
          }
        }
        wake?.();
      };
    },
    async switchLocale(locale) {
      known(locale);
      wake?.();
      switches += 1;
      const self = switches;
      const current = (): boolean => switches === self;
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
      // Shown nowhere, as a `<ParlaLoad>` that failed: it would fail every switch.
      const failed = new Set<number>();
      let missing = missingIn(locale, failed);
      try {
        while (current() && missing.length > 0) {
          report({ pending: true });
          // oxlint-disable-next-line no-await-in-loop -- a load meanwhile adds to what is missing
          await Promise.race([
            Promise.all(
              missing.map(async (id) => {
                try {
                  await accessor(id, locale);
                } catch (error) {
                  // One that never loaded anywhere fails no switch; a release meanwhile ended this wait already.
                  await Promise.allSettled(downloads(id));
                  if (loadedOnce(id)) {
                    throw error;
                  }
                  failed.add(id);
                }
              }),
            ),
            // Settles at the next switch or release: the running one need not wait for those downloads.
            // oxlint-disable-next-line no-loop-func -- the executor runs at once, in this iteration
            new Promise<void>((resolve) => {
              wake = resolve;
            }),
          ]);
          // In the same microtask as the switch: a load between the two would be missing after it.
          missing = missingIn(locale, failed);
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
  return parla;
}
