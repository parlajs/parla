import type { Locale } from './catalog.ts';
import { namespaceIds } from './ids.ts';
import type { Parla, ParlaOptions, Render } from './instance.ts';
import { screen, shown } from './instances.ts';
import type { Screen } from './instances.ts';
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

/** An instance of either kind: `createParla` and `createParlaWith` type what it takes. */
export function createInstance<Node>(options: ParlaOptions<Node> & Render<Node>): Parla<Node> {
  const { locales, sourceLocale, format } = options.catalog;
  if (format !== FORMAT) {
    throw new Error(
      parlaMessage(`catalog.js needs another @parlajs/${format > FORMAT ? 'core' : 'compiler'}`),
    );
  }
  const { resolve: resolveList, loaderOf } = namespaceIds(locales);
  // On first use, as `held`: a server's instance per request needs neither.
  let listeners: Set<() => void> | undefined;
  const perLocale = sharedBy(options);
  const translations = new Map<string, Settled>();
  const reads = new Map<string, Reads>();
  // What `loaded` may return: what this instance loaded or retained.
  const asked = new Set<number>();
  // What switches load: each retain's list, and what `load` loaded since its last retain, with its locales.
  let held: Set<ReadonlyArray<number>> | undefined;
  const loose = new Map<number, ReadonlyArray<Locale>>();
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
  const valuesOf = (list: Resolved, locale: string): object => {
    const t: Record<string, unknown> = {};
    const values = perLocale.get(locale)?.values;
    for (const [name, id] of list) {
      t[name] = values?.get(loaderOf(id, locale));
    }
    return t;
  };

  const isLoaded = (id: number, locale: string): boolean =>
    perLocale.get(locale)?.values.has(loaderOf(id, locale)) === true;

  // The downloads this instance started or read: another's retry of one that failed here is not its own.
  const mine = new WeakSet<Promise<void>>();

  // Loaded or still loading for this instance: a failed one is forgotten.
  const started = (id: number, locale: string): boolean =>
    mine.has(perLocale.get(locale)?.accessors.get(loaderOf(id, locale)) as Promise<void>);

  // oxlint-disable-next-line typescript/promise-function-async -- `async` would add microtasks
  const accessor = (id: number, locale: string): Promise<void> => {
    asked.add(id);
    let shared = perLocale.get(locale);
    if (!shared) {
      shared = sharedIn(locale, options);
      perLocale.set(locale, shared);
    }
    const promise = accessorIn(shared, loaderOf(id, locale));
    mine.add(promise);
    return promise;
  };

  const fetchTranslations = async (
    list: Resolved,
    { locale, key }: { locale: Locale; key: string },
  ): Promise<object> => {
    try {
      await Promise.all(list.map(async ([, id]) => accessor(id, locale)));
      // oxlint-disable-next-line no-use-before-define -- all loaded now, so `load` fulfils this promise
      return load(list, locale).value as object;
    } catch (error) {
      // Forgotten at once, so the next `load` tries again.
      translations.delete(key);
      throw error;
    }
  };

  const load = (list: Resolved, locale: Locale): Settled => {
    const key = `${locale}\u0000${list.map(([, id]) => id).join('\u0000')}`;
    let promise = translations.get(key);
    if (!promise?.value && list.every(([, id]) => isLoaded(id, locale))) {
      // Loaded by a switch, or before `fetchTranslations` resumed: fulfilled now, so nothing suspends.
      for (const [, id] of list) {
        void accessor(id, locale);
      }
      const value = valuesOf(list, locale);
      promise ??= Promise.resolve(value);
      promise.status = 'fulfilled';
      promise.value = value;
    }
    promise ??= fetchTranslations(list, { locale, key });
    translations.set(key, promise);
    return promise;
  };

  // Before the namespaces settle, `load` would download them; after, it builds `t` from what settled.
  const settled = (list: Resolved, locale: Locale): boolean =>
    list.every(([, id]) => asked.has(id) && isLoaded(id, locale));

  const notify = (): void => {
    for (const listener of listeners ?? []) {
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

  // The list a read just resolved: resolving it again in `parla.load` cost a fifth of a first load.
  let fresh: Resolved | undefined;

  const readOrLoad = (list: ReadonlyArray<Namespace>, locale: Locale): Settled => {
    let promise = again(reads.get(locale), list);
    fresh = undefined;
    if (!promise) {
      const resolved = resolveList(list);
      promise = load(resolved, known(locale));
      remember(reads, { list, locale, promise });
      // Set last: a loader runs in `load`, and may read another list.
      fresh = resolved;
    }
    return promise;
  };

  // Not a getter: V8 keeps an object that has one, and all it closes over, until a full collection.
  const parla: Mutable<Node> & {
    readonly [shown]: typeof readOrLoad;
    [screen]?: Screen;
  } = {
    [shown]: readOrLoad,
    locale: known(options.locale ?? sourceLocale),
    locales,
    pending: false,
    error: undefined,
    load(list, locale) {
      const target = known(locale ?? parla.locale);
      const read = readOrLoad(list, target);
      // Kept for switches until a later `retain` of them is released: a route's loader loads for a component.
      const only = [target];
      for (const [, id] of fresh ?? resolveList(list)) {
        const asking = loose.get(id) ?? only;
        loose.set(id, asking.includes(target) ? asking : [...asking, target]);
      }
      fresh = undefined;
      let promise: Promise<object> = read;
      // A route's page may mount in a locale an adapter still shows, holding a switch back.
      for (const [onScreen] of locale ? [] : (parla[screen] ?? [])) {
        if (onScreen !== target) {
          // oxlint-disable-next-line promise/prefer-await-to-then -- shorter than an async function
          promise = Promise.all([promise, readOrLoad(list, onScreen)]).then(([t]) => t);
        }
      }
      return promise as never;
    },
    loaded(list, locale = parla.locale) {
      const promise =
        again(reads.get(locale), list) ??
        (settled(resolveList(list), known(locale)) ? readOrLoad(list, locale) : undefined);
      return promise?.value as never;
    },
    retain(list) {
      const ids = resolveList(list).map(([, id]) => id);
      for (const id of ids) {
        asked.add(id);
        // Its release ends what an earlier `load` kept, once downloaded: a route's may not be yet.
        const loading = (loose.get(id) ?? []).filter(
          (locale) => !isLoaded(id, locale) && started(id, locale),
        );
        if (loading.length > 0) {
          loose.set(id, loading);
        } else {
          loose.delete(id);
        }
      }
      held ??= new Set();
      held.add(ids);
      return () => {
        held?.delete(ids);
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
      // What is kept and on screen, started in the current locale, and in `kept` from `from` on, retained.
      const missingIn = (from: number): Array<number> => {
        const kept = [...loose.keys()];
        // Not `[...held].flat()`: a switch with nothing to load spent most of its time there.
        for (const ids of held ?? []) {
          kept.push(...ids);
        }
        return kept.filter(
          (id) => !isLoaded(id, locale) && (started(id, parla.locale) || kept.includes(id, from)),
        );
      };
      // Once, also what is retained off screen: it may show next, and its failure fails nothing.
      let missing = missingIn(loose.size);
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
                  // Off screen, as a `<ParlaLoad>` showing its failure: its tree loads it after the switch.
                  if (started(id, parla.locale)) {
                    throw error;
                  }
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
          missing = missingIn(Infinity);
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
      listeners ??= new Set();
      listeners.add(listener);
      return () => {
        listeners?.delete(listener);
      };
    },
  };
  return parla;
}
