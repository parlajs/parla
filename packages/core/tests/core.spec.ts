import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { parseAcceptLanguage } from '../src/acceptLanguage.ts';
import { checkInstance, createParlaWith, loadedShown, loadShown, showing } from '../src/adapter.ts';
import { createParla, textDirection, escapeHtml, matchLocale } from '../src/index.ts';
import type { Catalog, Namespace, NamespaceKind, Parla } from '../src/index.ts';
import type { Loader, MessageModule } from '../src/namespace.ts';
import type { MessageRuntime } from '../src/runtime.ts';

interface Common {
  nav: { home: () => string };
}

interface Messages {
  [key: string]: string | Messages;
}

const accessorOf = (messages: Messages): object =>
  Object.fromEntries(
    Object.entries(messages).map(([k, v]) => [
      k,
      typeof v === 'string' ? (): string => v : accessorOf(v),
    ]),
  );

// What `parla build` emits: one factory per chunk, returning the accessor tree.
const chunk = (messages: Messages): MessageModule => ({ default: () => accessorOf(messages) });

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

// A chunk that formats a number, so the locale `Intl` picked shows.
const amountChunk: Loader = async () =>
  Promise.resolve({
    default: (rt: MessageRuntime): object => ({ n: (): string => rt.str(12_345.5) }),
  });

// A chunk with a tag, as `Read the <link>terms</link>` compiles.
const legalChunk: Loader = async () =>
  Promise.resolve({
    default: (rt: MessageRuntime): object => ({
      terms: (p: Record<string, unknown>): unknown =>
        rt.rich(['Read the ', rt.tag(p, 'link', ['terms'])]),
    }),
  });
interface Legal {
  terms: (p: { link: (children: string) => string }) => string;
}

const unreachable: Loader = async () => Promise.reject(new Error('offline'));

const hung: Loader = async () => new Promise(() => {});

// Resolves after a while, to race what should have settled at once.
const stillPending = async (): Promise<string> =>
  new Promise((resolve) => {
    setTimeout(resolve, 50, 'pending');
  });

type Built = Namespace<string, NamespaceKind, 'en' | 'it'>;

function makeNamespaces(): {
  common: Built;
  checkout: Built;
  calls: Array<string>;
} {
  const calls: Array<string> = [];
  const loader =
    (locale: string, ns: string, messages: Messages): Loader =>
    async () => {
      calls.push(`${locale}/${ns}`);
      return Promise.resolve(chunk(messages));
    };
  const common = {
    name: 'common',
    load: {
      en: loader('en', 'common', { nav: { home: 'Home' } }),
      it: loader('it', 'common', { nav: { home: 'Inizio' } }),
    },
  };
  const checkout = {
    name: 'checkout',
    load: {
      en: loader('en', 'checkout', { title: 'Checkout' }),
      it: loader('it', 'checkout', { title: 'Cassa' }),
    },
  };
  return { common, checkout, calls };
}

// `ns`, whose download in `locale` waits for `held.resolve`.
function heldIn(ns: Built, locale: 'en' | 'it'): [Built, PromiseWithResolvers<undefined>] {
  const held = Promise.withResolvers<undefined>();
  const loader = locale === 'en' ? ns.load.en : ns.load.it;
  const load = async (): Promise<MessageModule> => {
    await held.promise;
    return loader();
  };
  return [{ ...ns, load: { ...ns.load, [locale]: load } }, held];
}

describe(checkInstance, () => {
  it('warns once for an instance another copy made, never for its own', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    onTestFinished(() => {
      warn.mockRestore();
    });
    const own = createParla({ catalog });
    // Without the symbol only this copy's instances have.
    const foreign = Object.fromEntries(Object.entries(own)) as typeof own;
    checkInstance(own);
    checkInstance(foreign);
    checkInstance(foreign);
    expect(warn.mock.calls).toStrictEqual([
      ['[parla] this instance comes from another copy of @parlajs/core: dedupe it'],
    ]);
  });
});

describe(showing, () => {
  it('has load also load the one shown, until stopped', async () => {
    const { common, checkout, calls } = makeNamespaces();
    const parla = createParla({ catalog: { ...catalog } });
    const stop = showing(parla, 'en');
    await parla.switchLocale('it');
    const t = await parla.load([common]);
    expect(t).toBe(parla.loaded([common]));
    expect(loadedShown(parla, { namespaces: [common], locale: 'en' })).toBeDefined();
    await parla.load([checkout]);
    // A later adapter's stays when an earlier one stops.
    const again = showing(parla, 'en');
    stop();
    await parla.load([checkout]);
    again();
    const after = makeNamespaces();
    await parla.load([after.common]);
    expect(calls).toStrictEqual(['it/common', 'en/common', 'it/checkout', 'en/checkout']);
    expect(after.calls).toStrictEqual(['it/common']);
  });

  it("keeps each adapter's locale until its own stop", async () => {
    const { common, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    const first = showing(parla, 'en');
    const second = showing(parla, 'en');
    await parla.switchLocale('it');
    second();
    second();
    await parla.load([common]);
    first();
    expect(calls).toStrictEqual(['it/common', 'en/common']);
  });
});

describe(createParla, () => {
  it('names the package to update when catalog.js is another format', () => {
    // @ts-expect-error -- a catalog.js from before 0.2, which has no format
    expect(() => createParla({ catalog: { locales: ['en'], sourceLocale: 'en' } })).toThrow(
      'catalog.js needs another @parlajs/compiler',
    );
    expect(() => createParla({ catalog: { ...catalog, format: 2 } })).toThrow(
      'catalog.js needs another @parlajs/core',
    );
  });

  it('formats with the catalog fallbacks where Intl lacks the locale', async () => {
    const amount: Namespace<string, NamespaceKind, 'en' | 'qaa'> = {
      name: 'amount',
      load: { en: amountChunk, qaa: amountChunk },
    };
    const parla = createParla({
      catalog: {
        locales: ['en', 'qaa'],
        sourceLocale: 'en',
        format: 1,
        fallbacks: { qaa: ['it', 'en'] },
      },
      locale: 'qaa',
    });
    const t = await parla.load([amount]);
    expect((t['amount'] as { n: () => string }).n()).toBe('12.345,5');
  });

  it('loads a namespace with a message named then', async () => {
    // oxlint-disable-next-line unicorn/no-thenable -- the key under test
    const messages = chunk({ then: 'Then' });
    const load = async (): Promise<MessageModule> => Promise.resolve(messages);
    const steps: Built = { name: 'steps', load: { en: load, it: load } };
    const parla = createParla({ catalog });
    const t = await parla.load([steps]);
    expect(Object.entries(t['steps'] as object)).toStrictEqual([['then', expect.any(Function)]]);
    await parla.switchLocale('it');
    expect(parla.loaded([steps])).toBeDefined();
  });

  it("skips Intl for small integers in the catalog's plainDigits locales", async () => {
    const small: Namespace<string, NamespaceKind, 'en' | 'ar-EG'> = {
      name: 'small',
      load: {
        en: async () => Promise.resolve({ default: (rt) => ({ n: (): string => rt.n(7) }) }),
        'ar-EG': async () => Promise.resolve({ default: (rt) => ({ n: (): string => rt.n(7) }) }),
      },
    };
    const digits = {
      locales: ['en', 'ar-EG'],
      sourceLocale: 'en',
      format: 1,
      plainDigits: { en: true } as const,
    };
    const n = async (locale: string): Promise<string> => {
      const t = await createParla({ catalog: digits, locale }).load([small]);
      return (t['small'] as { n: () => string }).n();
    };
    await expect(n('ar-EG')).resolves.toBe('٧');
    const numbers = vi.spyOn(Intl, 'NumberFormat');
    onTestFinished(() => {
      numbers.mockRestore();
    });
    await expect(n('en')).resolves.toBe('7');
    expect(numbers).not.toHaveBeenCalled();
  });

  it('shares what it loaded with the instances of the same options only', async () => {
    const own: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };
    const factories: Array<string> = [];
    const once: Loader = async () =>
      Promise.resolve({
        default: (rt: MessageRuntime): object => {
          factories.push(rt.locale);
          return { hi: (): string => rt.n(1) };
        },
      });
    // One loader for two locales: each still gets its own runtime.
    const ns = { name: 'once', load: { en: once, it: once } };
    const options: { catalog: Catalog; timeZone?: string } = { catalog: own };
    const hi = async (parla: Parla): Promise<{ hi: () => string }> => {
      const t = await parla.load([ns]);
      return t['once'] as unknown as { hi: () => string };
    };
    const first = await hi(createParla(options));
    const again = createParla({ ...options });
    expect(again.loaded([ns])).toBeUndefined();
    await expect(hi(again)).resolves.toBe(first);
    await again.switchLocale('it');
    expect(factories).toStrictEqual(['en', 'it']);
    // The same object, changed since.
    options.timeZone = 'Europe/Rome';
    await expect(hi(createParla(options))).resolves.not.toBe(first);
    const escaped = await hi(createParla({ catalog: own, escape: (text) => `[${text}]` }));
    expect(escaped.hi()).toBe('[1]');
  });

  it("renders tags through an adapter's wrapTag, sharing no runtime with an instance without it", async () => {
    const own: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };
    const ns = { name: 'legal', load: { en: legalChunk, it: legalChunk } };
    const terms = async (parla: Parla): Promise<string> => {
      const t = await parla.load([ns]);
      return (t['legal'] as unknown as Legal).terms({ link: (c) => `[${c}]` });
    };
    await expect(terms(createParla({ catalog: own }))).resolves.toBe('Read the [terms]');
    const upper = createParlaWith<string>(
      { catalog: own },
      { wrapTag: (tag, children) => tag(children.toUpperCase()) },
    );
    await expect(terms(upper)).resolves.toBe('Read the [TERMS]');
  });

  it('hands a new instance what another loaded, without a tick', async () => {
    const { common, calls } = makeNamespaces();
    const own: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };
    const t = await createParla({ catalog: own }).load([common]);
    const parla = createParla({ catalog: own });
    expect(parla.load([common])).toHaveProperty('status', 'fulfilled');
    expect(parla.loaded([common])?.['common']).toBe(t['common']);
    expect(calls).toStrictEqual(['en/common']);
  });

  it('keeps what the last eight options share', async () => {
    const own: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };
    const { common } = makeNamespaces();
    const inZone = (zone: number): Parla =>
      createParla({ catalog: own, timeZone: `Etc/GMT+${zone}` });
    const isShared = (zone: number): boolean =>
      (inZone(zone).load([common]) as { status?: string }).status === 'fulfilled';
    for (let zone = 1; zone <= 8; zone += 1) {
      // oxlint-disable-next-line no-await-in-loop -- one after the other, as the order is tested
      await inZone(zone).load([common]);
    }
    expect(isShared(1)).toBe(true);
    // The ninth takes the place of the second, as the first was just used.
    await inZone(9).load([common]);
    expect(isShared(1)).toBe(true);
    expect(isShared(3)).toBe(true);
    expect(isShared(2)).toBe(false);
  });

  it('resolves a list it has read once', async () => {
    const { common, checkout } = makeNamespaces();
    let reads = 0;
    const counted = {
      ...checkout,
      get name(): string {
        reads += 1;
        return 'checkout';
      },
    };
    const parla = createParla({ catalog });
    await parla.load([common, counted]);
    const t = parla.loaded([common, counted]);
    await parla.load([common]);
    reads = 0;
    // A fresh array each time, as a component passes.
    expect(parla.loaded([common, counted])).toBe(t);
    await expect(loadShown(parla, { namespaces: [common, counted] })).resolves.toBe(t);
    expect(reads).toBe(0);
    await parla.load([counted]);
    await parla.load([counted]);
    reads = 0;
    await loadShown(parla, { namespaces: [counted] });
    expect(reads).toBe(0);
    expect(parla.loaded([common])).not.toBe(t);
    expect(parla.loaded([counted, common])).toBe(t);
    expect(parla.loaded([counted])).not.toBe(t);
  });

  it('reads the list as it is now, for the locale it is now', async () => {
    const { common, checkout } = makeNamespaces();
    const parla = createParla({ catalog });
    const list = [common];
    const t = await parla.load(list);
    list.push(checkout);
    await expect(parla.load(list)).resolves.toHaveProperty('checkout');
    list.pop();
    expect(parla.loaded(list)).toBe(t);
    await parla.switchLocale('it');
    expect(parla.loaded(list)).not.toBe(t);
    expect(loadedShown(parla, { namespaces: list, locale: 'en' })).toBe(t);
  });

  it('loads each namespace once and returns messages keyed by name', async () => {
    const { common, checkout, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    const [a, b] = await Promise.all([
      parla.load([common, checkout]),
      parla.load([checkout, common, common]),
    ]);
    // The same set of namespaces is one cached object, whatever the order.
    expect(a).toBe(b);
    expect((a['common'] as Common).nav.home()).toBe('Home');
    const single = await parla.load([common]);
    expect(single['common']).toBe(a['common']);
    expect(calls).toStrictEqual(['en/checkout', 'en/common']);
  });

  it("formats dates in its timeZone, not the host's", async () => {
    const dates = {
      name: 'dates',
      load: {
        en: async (): Promise<MessageModule> =>
          Promise.resolve({
            default: (rt) => ({ day: (d: Date) => rt.f('date', d, { day: 'numeric' }) }),
          }),
        it: async (): Promise<MessageModule> => Promise.reject(new Error('unused')),
      },
    };
    const late = new Date(Date.UTC(2026, 10, 28, 3));
    const day = async (timeZone: string): Promise<string> => {
      const t = await createParla({ catalog, timeZone }).load([dates]);
      return (t['dates'] as unknown as { day: (d: Date) => string }).day(late);
    };
    await expect(day('Europe/Rome')).resolves.toBe('28');
    await expect(day('America/Los_Angeles')).resolves.toBe('27');
  });

  it('escapes params, not translations or markup, when given escape', async () => {
    type Welcome = (p: { name: string; b: (c: string) => string }) => string;
    const mail = {
      name: 'mail',
      load: {
        en: async (): Promise<MessageModule> =>
          Promise.resolve({
            default: (rt) => ({
              welcome: (p: Record<string, unknown>) =>
                rt.rich([
                  '<p>Hi ',
                  rt.tag(p, 'b', [rt.str(p['name'])]),
                  ', ',
                  rt.f('string', p['name']),
                  '</p>',
                ]),
            }),
          }),
        it: async (): Promise<MessageModule> => Promise.reject(new Error('unused')),
      },
    };
    const welcome = async (escape?: (text: string) => string): Promise<string> => {
      const parla = createParla(escape ? { catalog, escape } : { catalog });
      const t = await parla.load([mail]);
      const message = (t['mail'] as unknown as { welcome: Welcome }).welcome;
      return message({ name: `<i>O'Brien & co</i>`, b: (c) => `<b>${c}</b>` });
    };
    const name = '&lt;i&gt;O&#39;Brien &amp; co&lt;/i&gt;';
    await expect(welcome(escapeHtml)).resolves.toBe(`<p>Hi <b>${name}</b>, ${name}</p>`);
    await expect(welcome()).resolves.toBe(
      `<p>Hi <b><i>O'Brien & co</i></b>, <i>O'Brien & co</i></p>`,
    );
    expect(escapeHtml('"a"')).toBe('&quot;a&quot;');
  });

  it('escapeHtml leaves no markup, attribute or entity a param could break out with', () => {
    const payloads = [
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '" onmouseover="alert(1)',
      "' onfocus='alert(1)",
      '&lt;script&gt;',
    ];
    for (const payload of payloads) {
      expect(escapeHtml(payload)).not.toMatch(/[<>"']|&(?!amp;|lt;|gt;|quot;|#39;)/);
    }
    // Escapes what is already escaped, so the reader sees what was sent.
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });

  it('loads where Array#toSorted is missing, as on Hermes', async () => {
    const { toSorted } = Array.prototype;
    // oxlint-disable-next-line no-extend-native -- stands in for an engine without it
    Object.defineProperty(Array.prototype, 'toSorted', { value: undefined, configurable: true });
    onTestFinished(() => {
      // oxlint-disable-next-line no-extend-native -- puts it back
      Object.defineProperty(Array.prototype, 'toSorted', { value: toSorted, configurable: true });
    });
    const { common, checkout } = makeNamespaces();
    const t = await createParla({ catalog }).load([common, checkout]);
    expect((t['common'] as Common).nav.home()).toBe('Home');
  });

  it('loads the namespaces loaded so far before switching locale, then never suspends', async () => {
    const { common, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    await parla.load([common]);
    const seen: Array<string> = [];
    parla.subscribe(() => {
      seen.push(`${parla.locale}${parla.pending ? '…' : ''}`);
    });
    await parla.switchLocale('it');
    expect(calls).toStrictEqual(['en/common', 'it/common']);
    expect(seen).toStrictEqual(['en…', 'it']);
    expect(parla.locale).toBe('it');
    const promise = parla.load([common]);
    expect(promise).toMatchObject({ status: 'fulfilled' });
    const t = await promise;
    expect((t['common'] as Common).nav.home()).toBe('Inizio');
  });

  it('switches without what a component retained, then released, as it left the screen', async () => {
    const { common, checkout, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    // A route's loader, then its layout and page; both leave.
    await parla.load([common, checkout]);
    const layout = parla.retain([common]);
    parla.retain([checkout])();
    layout();
    await parla.switchLocale('it');
    expect(calls).toStrictEqual(['en/checkout', 'en/common']);
    expect(parla.loaded([common])).toBeUndefined();
  });

  it('keeps what a load asked for when a retain from before it is released', async () => {
    const { common, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    const leaving = parla.retain([common]);
    // The next route's loader, before its page mounts.
    await parla.load([common]);
    leaving();
    await parla.switchLocale('it');
    expect(calls).toStrictEqual(['en/common', 'it/common']);
    expect(parla.loaded([common])).toBeDefined();
  });

  it('keeps what a load still downloads when a retain made meanwhile is released', async () => {
    const { common, calls } = makeNamespaces();
    const [slow, download] = heldIn(common, 'en');
    const parla = createParla({ catalog });
    const route = parla.load([slow]);
    parla.retain([slow])();
    const switching = parla.switchLocale('it');
    download.resolve(undefined);
    await route;
    await expect(switching).resolves.toBe(true);
    expect(calls).toStrictEqual(['it/common', 'en/common']);
    expect(parla.loaded([slow])).toBeDefined();
  });

  it('keeps what a load still downloads when a later one in another locale failed', async () => {
    const { common } = makeNamespaces();
    let attempts = 0;
    const [slow, download] = heldIn(
      {
        ...common,
        load: {
          ...common.load,
          it: async (): Promise<MessageModule> => {
            attempts += 1;
            return attempts === 1 ? Promise.reject(new Error('offline')) : common.load.it();
          },
        },
      },
      'en',
    );
    const parla = createParla({ catalog });
    const route = parla.load([slow]);
    await expect(parla.load([slow], 'it')).rejects.toThrow('offline');
    parla.retain([slow])();
    download.resolve(undefined);
    await route;
    await expect(parla.switchLocale('it')).resolves.toBe(true);
    expect(parla.loaded([slow])).toBeDefined();
  });

  it('keeps a namespace while one retain of it holds, however often another is released', async () => {
    const { common, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    const header = parla.retain([common]);
    const footer = parla.retain([common]);
    header();
    header();
    await parla.switchLocale('it');
    expect(calls).toStrictEqual(['it/common']);
    footer();
  });

  it('switches although a namespace released during the switch fails to download', async () => {
    const { common } = makeNamespaces();
    const gone = {
      name: 'gone',
      load: {
        en: common.load.en,
        it: async (): Promise<MessageModule> => {
          await new Promise((resolve) => {
            setTimeout(resolve, 20);
          });
          throw new Error('404 gone.it');
        },
      },
    };
    const parla = createParla({ catalog });
    await parla.load([gone]);
    const release = parla.retain([gone]);
    const switching = parla.switchLocale('it');
    await new Promise((resolve) => {
      setTimeout(resolve, 1);
    });
    release();
    await expect(switching).resolves.toBe(true);
    expect([parla.locale, parla.error]).toStrictEqual(['it', undefined]);
  });

  it('keeps for switches a namespace still downloading in a list that failed on another', async () => {
    const { common, checkout, calls } = makeNamespaces();
    const [slow, held] = heldIn(checkout, 'en');
    const down = { name: 'down', load: { en: unreachable, it: common.load.it } };
    const parla = createParla({ catalog });
    const first = parla.load([slow]);
    await expect(parla.load([down, slow])).rejects.toThrow('offline');
    held.resolve(undefined);
    await first;
    await parla.switchLocale('it');
    expect(calls).toStrictEqual(['en/checkout', 'it/checkout']);
    expect(parla.loaded([slow])).toBeDefined();
  });

  it('keeps for switches a namespace a load in another locale downloads, though one failed', async () => {
    const { common } = makeNamespaces();
    const [flaky, held] = heldIn({ ...common, load: { ...common.load, en: unreachable } }, 'it');
    const parla = createParla({ catalog });
    const italian = parla.load([flaky], 'it');
    await expect(parla.load([flaky], 'en')).rejects.toThrow('offline');
    held.resolve(undefined);
    await italian;
    expect(parla.loaded([flaky], 'it')).toBeDefined();
  });

  it('reads after a switch what is retained, though its load failed before', async () => {
    const { checkout } = makeNamespaces();
    const flaky = { ...checkout, load: { ...checkout.load, en: unreachable } };
    const parla = createParla({ catalog });
    const release = parla.retain([flaky]);
    await expect(parla.load([flaky])).rejects.toThrow('offline');
    await parla.switchLocale('it');
    expect(parla.loaded([flaky])).toBeDefined();
    release();
  });

  it('switches although a retained namespace never loaded in any locale', async () => {
    const broken = { name: 'broken', load: { en: unreachable, it: unreachable } };
    const parla = createParla({ catalog });
    const release = parla.retain([broken]);
    await expect(parla.load([broken])).rejects.toThrow('offline');
    await expect(parla.switchLocale('it')).resolves.toBe(true);
    release();
  });

  it('rejects a switch, keeping the locale, where a namespace still downloading fails', async () => {
    const { common } = makeNamespaces();
    const [slow, held] = heldIn({ ...common, load: { ...common.load, it: unreachable } }, 'en');
    const parla = createParla({ catalog });
    const loading = parla.load([slow]);
    // At once, while `slow` still downloads.
    await expect(parla.switchLocale('it')).rejects.toThrow('offline');
    expect(parla.locale).toBe('en');
    held.resolve(undefined);
    await loading;
    expect(parla.loaded([slow])).toBeDefined();
  });

  it('rejects a switch at once where a namespace on screen fails, though an earlier one still downloads', async () => {
    const { common } = makeNamespaces();
    const a = { name: 'a', load: { en: common.load.en, fr: hung, it: unreachable } };
    const parla = createParla({ catalog: { ...catalog, locales: ['en', 'fr', 'it'] } });
    await parla.load([a]);
    const release = parla.retain([a]);
    const first = parla.switchLocale('fr');
    await vi.waitFor(() => {
      expect(parla.pending).toBe(true);
    });
    await expect(Promise.race([parla.switchLocale('it'), stillPending()])).rejects.toThrow(
      'offline',
    );
    await expect(first).resolves.toBe(false);
    expect(parla.locale).toBe('en');
    release();
  });

  it('rejects a switch at once where a namespace still downloading for the current locale fails', async () => {
    const a = { name: 'a', load: { en: hung, it: unreachable } };
    const parla = createParla({ catalog });
    void parla.load([a]);
    await expect(Promise.race([parla.switchLocale('it'), stillPending()])).rejects.toThrow(
      'offline',
    );
  });

  it('rejects a switch where a namespace that failed for it loads again for the current locale meanwhile', async () => {
    const { common, checkout } = makeNamespaces();
    const [b, held] = heldIn(common, 'it');
    let attempts = 0;
    const c = {
      name: 'c',
      load: {
        en: async (): Promise<MessageModule> => {
          attempts += 1;
          return attempts === 1 ? Promise.reject(new Error('offline')) : checkout.load.en();
        },
        it: unreachable,
      },
    };
    const parla = createParla({ catalog });
    await parla.load([b]);
    const releaseB = parla.retain([b]);
    const releaseC = parla.retain([c]);
    await expect(loadShown(parla, { namespaces: [c] })).rejects.toThrow('offline');
    const switching = parla.switchLocale('it');
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    // A retry, as a component's error boundary resets.
    await loadShown(parla, { namespaces: [c] });
    held.resolve(undefined);
    await expect(switching).rejects.toThrow('offline');
    expect(parla.locale).toBe('en');
    releaseB();
    releaseC();
  });

  it('switches although a namespace it failed to load was loaded since by another instance', async () => {
    const { common } = makeNamespaces();
    let attempts = 0;
    const a = {
      name: 'a',
      load: {
        en: async (): Promise<MessageModule> => {
          attempts += 1;
          return attempts === 1 ? Promise.reject(new Error('offline')) : common.load.en();
        },
        it: unreachable,
      },
    };
    const one = createParla({ catalog });
    const two = createParla({ catalog });
    const release = one.retain([a]);
    await expect(loadShown(one, { namespaces: [a] })).rejects.toThrow('offline');
    await two.load([a]);
    await expect(one.switchLocale('it')).resolves.toBe(true);
    release();
  });

  it.each(Array.from({ length: 6 }, (_, i) => i))(
    'reads at a switch a list loaded during it, though the switch lands %i microtasks after its download',
    async (microtasks) => {
      const { common, checkout } = makeNamespaces();
      const [b, held] = heldIn(common, 'it');
      const c = { ...checkout, load: { ...checkout.load, it: hung } };
      const parla = createParla({ catalog });
      await parla.load([b, c]);
      const releaseB = parla.retain([b]);
      const releaseC = parla.retain([c]);
      const read: Array<boolean> = [];
      parla.subscribe(() => {
        read.push(parla.loaded([b]) !== undefined);
      });
      const switching = parla.switchLocale('it');
      void loadShown(parla, { namespaces: [b], locale: 'it' });
      held.resolve(undefined);
      await held.promise;
      for (let i = 0; i < microtasks; i += 1) {
        // oxlint-disable-next-line no-await-in-loop -- one microtask each
        await Promise.resolve();
      }
      releaseC();
      await switching;
      expect([parla.locale, read.at(-1)]).toStrictEqual(['it', true]);
      releaseB();
    },
  );

  it('switches without waiting for a namespace released during the switch', async () => {
    const { common } = makeNamespaces();
    const hanging = {
      name: 'hanging',
      load: { en: common.load.en, it: async (): Promise<MessageModule> => new Promise(() => {}) },
    };
    const parla = createParla({ catalog });
    const release = parla.retain([hanging]);
    const switching = parla.switchLocale('it');
    await Promise.resolve();
    await Promise.resolve();
    release();
    const late = new Promise((resolve) => {
      setTimeout(resolve, 50, 'pending');
    });
    await expect(Promise.race([switching, late])).resolves.toBe(true);
  });

  it('loads for a switch what is retained, though never loaded', async () => {
    const { checkout, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    const release = parla.retain([checkout]);
    await parla.switchLocale('it');
    expect(calls).toStrictEqual(['it/checkout']);
    expect(parla.loaded([checkout])).toBeDefined();
    release();
  });

  it('also loads, before switching, a namespace first loaded during the switch', async () => {
    const { common, checkout } = makeNamespaces();
    const [slow, held] = heldIn(common, 'it');
    const parla = createParla({ catalog });
    await parla.load([slow]);
    const switching = parla.switchLocale('it');
    // a component mounting while `common` downloads for `it`
    await parla.load([checkout]);
    held.resolve(undefined);
    await switching;
    expect(parla.locale).toBe('it');
    expect(parla.load([checkout])).toHaveProperty('status', 'fulfilled');
  });

  it.each(Array.from({ length: 16 }, (_, i) => i))(
    'has a namespace loaded %i microtasks into a switch ready once switched, as frameworks render in them',
    async (microtasks) => {
      const { common, checkout } = makeNamespaces();
      const parla = createParla({ catalog });
      await parla.load([common]);
      const ready: Array<boolean> = [];
      let started = false;
      parla.subscribe(() => {
        if (parla.locale === 'it') {
          ready.push(!started || parla.loaded([checkout]) !== undefined);
        }
      });
      const switching = parla.switchLocale('it');
      for (let i = 0; i < microtasks; i += 1) {
        // oxlint-disable-next-line no-await-in-loop -- one microtask each
        await Promise.resolve();
      }
      if (parla.locale === 'en') {
        started = true;
        void parla.load([checkout]);
      }
      await switching;
      expect(ready).toStrictEqual([true]);
    },
  );

  it('has no getters, which keep a dropped instance in memory until a full collection', () => {
    const props = Object.values(Object.getOwnPropertyDescriptors(createParla({ catalog })));
    expect(props.filter((prop) => 'get' in prop)).toStrictEqual([]);
  });

  it('notifies after the call that switches returns, though nothing is left to load', async () => {
    const parla = createParla({ catalog });
    const listener = vi.fn<() => void>();
    parla.subscribe(listener);
    const switching = parla.switchLocale('it');
    expect(listener).not.toHaveBeenCalled();
    await switching;
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('is pending while a switch downloads, and keeps why it failed until the next one', async () => {
    const { common } = makeNamespaces();
    const offline = {
      ...common,
      load: {
        ...common.load,
        it: async (): Promise<MessageModule> => Promise.reject(new Error('offline')),
      },
    };
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([offline]);
    const seen: Array<[boolean, unknown]> = [];
    parla.subscribe(() => {
      seen.push([parla.pending, parla.error]);
    });
    await expect(parla.switchLocale('it')).rejects.toThrow('offline');
    expect(parla.locale).toBe('en');
    expect(seen).toStrictEqual([
      [true, undefined],
      [false, new Error('offline')],
    ]);
    await parla.switchLocale('en');
    expect(seen.at(-1)).toStrictEqual([false, undefined]);
  });

  it('stays pending until the last of several switches settles', async () => {
    const { common } = makeNamespaces();
    const [slow, held] = heldIn(common, 'it');
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([slow]);
    const first = parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(parla.pending).toBe(true);
    });
    // Back to the current locale, with nothing to load, while `it` downloads.
    await parla.switchLocale('en');
    expect(parla.pending).toBe(false);
    held.resolve(undefined);
    await first;
    expect([parla.locale, parla.pending]).toStrictEqual(['en', false]);
  });

  it('keeps the last of several switches, and tells the one it replaced', async () => {
    const { common } = makeNamespaces();
    const [slow, held] = heldIn(common, 'it');
    const parla = createParla({ catalog });
    await parla.load([slow]);
    const first = parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(parla.pending).toBe(true);
    });
    await expect(parla.switchLocale('en')).resolves.toBe(true);
    // Before `it` downloads: a superseded switch need not wait for it.
    await expect(first).resolves.toBe(false);
    held.resolve(undefined);
    await held.promise;
    await Promise.resolve();
    expect(parla.locale).toBe('en');
  });

  it.each(Array.from({ length: 12 }, (_, i) => i))(
    'resolves to false a switch replaced %i microtasks into its failure',
    async (microtasks) => {
      const { common } = makeNamespaces();
      const [failing, held] = heldIn(
        { ...common, load: { ...common.load, it: unreachable } },
        'it',
      );
      const parla = createParla({ catalog });
      await parla.load([failing]);
      const first = parla.switchLocale('it');
      await vi.waitFor(() => {
        expect(parla.pending).toBe(true);
      });
      held.resolve(undefined);
      for (let i = 0; i < microtasks; i += 1) {
        // oxlint-disable-next-line no-await-in-loop -- one microtask each
        await Promise.resolve();
      }
      // Failed already, as it reported.
      const replacedFirst = parla.error === undefined;
      await parla.switchLocale('en');
      const outcome = await first.catch(() => 'rejected');
      expect(outcome).toBe(replacedFirst ? false : 'rejected');
    },
  );

  it('runs every listener and switches, though one throws, then reports its error', async () => {
    const parla = createParla({ catalog });
    const thrown = new Error('listener');
    const reported: Array<() => void> = [];
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((callback) => {
      reported.push(callback);
    });
    onTestFinished(() => {
      queue.mockRestore();
    });
    const after = vi.fn<() => void>();
    parla.subscribe(() => {
      throw thrown;
    });
    parla.subscribe(after);
    await expect(parla.switchLocale('it')).resolves.toBe(true);
    queue.mockRestore();
    expect([parla.locale, parla.error]).toStrictEqual(['it', undefined]);
    expect(after).toHaveBeenCalledTimes(1);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toThrow(thrown);
  });

  it('marks settled promises for React and retries a failed download at once, without a timer', async () => {
    const failure = new Error('offline');
    let attempts = 0;
    const flaky = {
      name: 'flaky',
      load: {
        en: async (): Promise<MessageModule> => {
          attempts += 1;
          if (attempts === 1) {
            throw failure;
          }
          return Promise.resolve(chunk({ ok: 'yes' }));
        },
        it: async (): Promise<MessageModule> => Promise.resolve(chunk({ ok: 'sì' })),
      },
    };
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const parla = createParla({ catalog });
    const first = parla.load([flaky]);
    expect(parla.load([flaky])).toBe(first);
    await expect(first).rejects.toBe(failure);
    // Nothing to keep Node from exiting.
    expect(vi.getTimerCount()).toBe(0);

    const second = parla.load([flaky]);
    expect(second).not.toBe(first);
    const t = await second;
    expect(second).toMatchObject({ status: 'fulfilled', value: t });
    expect(attempts).toBe(2);
  });

  it('switches locale after a namespace failed to load', async () => {
    const { common } = makeNamespaces();
    const gone = {
      name: 'gone',
      load: {
        en: async (): Promise<MessageModule> => Promise.reject(new Error('404 gone.en')),
        it: async (): Promise<MessageModule> => Promise.reject(new Error('404 gone.it')),
      },
    };
    const parla = createParla({ catalog });
    await parla.load([common]);
    await expect(parla.load([gone])).rejects.toThrow('404 gone.en');
    await parla.switchLocale('it');
    expect(parla.locale).toBe('it');
  });

  it('retries a loader that throws at once, as one that rejects', async () => {
    let attempts = 0;
    const eager = {
      name: 'eager',
      load: {
        // oxlint-disable-next-line typescript/promise-function-async -- it throws instead of rejecting
        en: (): Promise<MessageModule> => {
          attempts += 1;
          if (attempts === 1) {
            throw new Error('offline');
          }
          return Promise.resolve(chunk({ ok: 'yes' }));
        },
        it: async (): Promise<MessageModule> => Promise.resolve(chunk({ ok: 'sì' })),
      },
    };
    await expect(createParla({ catalog }).load([eager])).rejects.toThrow('offline');
    await expect(createParla({ catalog }).load([eager])).resolves.toHaveProperty('eager');
  });

  it('reads loaded namespaces without downloading, as load would return them', async () => {
    const { common, checkout, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    expect(parla.loaded([common])).toBeUndefined();
    expect(calls).toStrictEqual([]);
    const t = await parla.load([common, checkout]);
    expect(parla.loaded([checkout, common])).toBe(t);
    expect(parla.loaded([common])?.['common']).toBe(t['common']);
    await parla.switchLocale('it');
    const italian = parla.loaded([common]);
    expect((italian?.['common'] as Common | undefined)?.nav.home()).toBe('Inizio');
    expect(calls).toStrictEqual(['en/checkout', 'en/common', 'it/checkout', 'it/common']);
  });

  it('loads and reads another locale than the current one, as a framework holding a switch needs', async () => {
    const { common, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    const english = await parla.load([common]);
    await parla.switchLocale('it');
    // The screen still shows English.
    expect(loadedShown(parla, { namespaces: [common], locale: 'en' })).toBe(english);
    await expect(loadShown(parla, { namespaces: [common], locale: 'en' })).resolves.toBe(english);
    const italian = parla.loaded([common]);
    expect(italian?.['common']).toHaveProperty('nav');
    expect(italian).not.toBe(english);
    expect(parla.locale).toBe('it');
    expect(calls).toStrictEqual(['en/common', 'it/common']);
  });

  it('rejects an unknown locale to load or read, keeping nothing for switches', async () => {
    const { common, calls } = makeNamespaces();
    const parla = createParla({ catalog });
    expect(() => {
      void loadShown(parla, { namespaces: [common], locale: 'fr' });
    }).toThrow(/unknown locale "fr"/);
    expect(() => loadedShown(parla, { namespaces: [common], locale: 'fr' })).toThrow(
      /unknown locale "fr"/,
    );
    await parla.switchLocale('it');
    expect(calls).toStrictEqual([]);
  });

  it('rejects an unknown locale', () => {
    expect(() => createParla({ catalog, locale: 'fr' })).toThrow(/unknown locale "fr"/);
  });
});

describe('namespace objects', () => {
  it('throw at once when built without one of the locales', () => {
    const { common } = makeNamespaces();
    const german = { name: 'german', load: { en: common.load.en } };
    expect(() => {
      void createParla({ catalog }).load([german]);
    }).toThrow('[parla] namespace "german" was built for en, not it');
  });

  it('point a string at the generated objects', () => {
    expect(() => {
      void createParla({ catalog }).load(['common' as never]);
    }).toThrow(/load takes namespace objects, not "common"/);
  });

  it('reject what is not one before reading it, such as a missed lookup', () => {
    const parla = createParla({ catalog });
    for (const [value, shown] of [
      [undefined, 'undefined'],
      [null, 'null'],
      [{ name: 'common' }, 'an object without name and load'],
      [{ name: 'common', load: null }, 'an object without name and load'],
    ] as const) {
      expect(() => {
        void parla.load([value as never]);
      }).toThrow(
        new TypeError(
          `[parla] load takes namespace objects, not ${shown}: import it from the generated namespaces/`,
        ),
      );
    }
    expect(() => {
      void parla.load([{ name: 'empty', load: {} }]);
    }).toThrow('[parla] namespace "empty" was built for no locale, not en, it');
  });

  it('load apart when two objects share a name, so each `t` gets its own', async () => {
    const app = makeNamespaces();
    const ui = makeNamespaces();
    const uiCommon = {
      ...ui.common,
      load: {
        en: ui.common.load.en,
        it: async (): Promise<MessageModule> => Promise.resolve(chunk({ nav: { home: 'UI' } })),
      },
    };
    const parla = createParla({ catalog });
    const t = await parla.load([app.common, app.common]);
    await parla.switchLocale('it');
    const tUi = await parla.load([uiCommon, ui.checkout]);
    expect((t['common'] as Common).nav.home()).toBe('Home');
    const tIt = await parla.load([app.common]);
    expect((tIt['common'] as Common).nav.home()).toBe('Inizio');
    expect((tUi['common'] as Common).nav.home()).toBe('UI');
    expect(app.calls).toStrictEqual(['en/common', 'it/common']);
    expect(() => {
      void parla.load([app.common, uiCommon]);
    }).toThrow('[parla] two namespaces named "common" in one load: t holds one per name');
  });
});

describe(matchLocale, () => {
  it('reads a string as an Accept-Language header, which a single tag is too', () => {
    const enIt = { locales: ['en', 'it'], sourceLocale: 'en' } as const;
    expect(matchLocale(enIt, 'pt-BR, it-IT;q=0.8, en;q=0.5')).toBe('it');
    expect(matchLocale(enIt, 'it_IT')).toBe('it');
    expect(matchLocale(enIt, 'it;q=0, en')).toBe('en');
    expect(matchLocale(enIt, null)).toBe('en');
    expect(matchLocale(enIt, undefined)).toBe('en');
    expect(matchLocale(enIt, [])).toBe('en');
  });

  it('matches exact tags, then base languages', () => {
    expect(matchLocale({ locales: ['en', 'it'], sourceLocale: 'en' }, ['it-IT', 'en'])).toBe('it');
    expect(matchLocale({ locales: ['en', 'pt-BR'], sourceLocale: 'en' }, ['pt-BR'])).toBe('pt-BR');
    expect(matchLocale({ locales: ['en', 'it'], sourceLocale: 'en' }, ['fr'])).toBe('en');
  });

  it('prefers the same script, then the same region, among tags of one language', () => {
    expect(
      matchLocale({ locales: ['zh-CN', 'zh-TW', 'en'], sourceLocale: 'en' }, ['zh-Hant-TW']),
    ).toBe('zh-TW');
    expect(matchLocale({ locales: ['zh-CN', 'zh-TW', 'en'], sourceLocale: 'en' }, ['zh-HK'])).toBe(
      'zh-TW',
    );
    expect(
      matchLocale({ locales: ['sr', 'sr-Latn', 'en'], sourceLocale: 'en' }, ['sr-Latn-RS']),
    ).toBe('sr-Latn');
    expect(matchLocale({ locales: ['en-GB', 'en-US'], sourceLocale: 'en-GB' }, ['en'])).toBe(
      'en-US',
    );
    expect(matchLocale({ locales: ['en', 'pt-BR'], sourceLocale: 'en' }, ['pt-PT'])).toBe('pt-BR');
    expect(matchLocale({ locales: ['en', 'it'], sourceLocale: 'en' }, ['not a tag', 'it'])).toBe(
      'it',
    );
    expect(matchLocale({ locales: ['en', 'it'], sourceLocale: 'en' }, ['it_IT'])).toBe('it');
    expect(matchLocale({ locales: ['es', 'es-ES'], sourceLocale: 'es' }, ['es_ES'])).toBe('es-ES');
    // a later, worse candidate keeps the better one; an invalid supported tag is skipped
    expect(
      matchLocale({ locales: ['zh-TW', 'zh-CN', 'not a tag', 'en'], sourceLocale: 'en' }, [
        'zh-HK',
      ]),
    ).toBe('zh-TW');
  });

  it('finds the closest relative of a region, in any order', () => {
    const locales = ['en-GB', 'en', 'es', 'es-419', 'pt', 'pt-PT', 'zh-Hant-TW', 'zh-HK', 'no'];
    const match = (tag: string): string => matchLocale({ locales, sourceLocale: 'en-GB' }, tag);
    const wanted = [
      'es-MX',
      'es-GQ',
      'en-CA',
      'en-GB-oxendict',
      'pt-AO',
      'zh-MO',
      'zh-Hant',
      'nb-NO',
    ];
    expect(wanted.map((tag) => match(tag))).toStrictEqual([
      'es-419',
      'es',
      'en',
      'en-GB',
      'pt-PT',
      'zh-HK',
      'zh-Hant-TW',
      'no',
    ]);
  });

  it('matches by subtags where Intl.Locale is missing, as on Hermes', () => {
    vi.stubGlobal('Intl', Object.create(Intl, { Locale: { value: undefined } }));
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    expect(matchLocale({ locales: ['en', 'de'], sourceLocale: 'en' }, ['de-AT'])).toBe('de');
    expect(
      matchLocale({ locales: ['zh-CN', 'zh-Hant', 'en'], sourceLocale: 'en' }, ['zh_Hant_HK']),
    ).toBe('zh-Hant');
    expect(
      matchLocale({ locales: ['pt-PT', 'pt-BR', 'en'], sourceLocale: 'en' }, ['pt-BR-x-foo']),
    ).toBe('pt-BR');
    expect(matchLocale({ locales: ['en', 'pt-BR'], sourceLocale: 'en' }, ['pt-PT'])).toBe('pt-BR');
    expect(matchLocale({ locales: ['en', 'it'], sourceLocale: 'en' }, ['1234', 'fr'])).toBe('en');
    expect(matchLocale({ locales: ['es', 'es-419'], sourceLocale: 'es' }, ['es-MX'])).toBe(
      'es-419',
    );
    // an extension's subtags are neither script nor region
    expect(
      matchLocale({ locales: ['sr-Cyrl', 'sr-Latn'], sourceLocale: 'sr-Cyrl' }, ['sr-u-nu-latn']),
    ).toBe('sr-Cyrl');
    expect(
      matchLocale({ locales: ['de-CA', 'de', 'en'], sourceLocale: 'en' }, ['de-u-ca-buddhist']),
    ).toBe('de');
  });
});

describe(textDirection, () => {
  it('follows the script, written or likely', () => {
    const tags = ['ar', 'he', 'ur-PK', 'pa-PK', 'ku-IQ', 'az-Arab', 'ur-Aran', 'ks_Arab_IN', 'iw'];
    expect(tags.filter((tag) => textDirection(tag) !== 'rtl')).toStrictEqual([]);
    const others = ['en', 'zh-TW', 'ar-Latn', 'pa-IN', 'ks-Deva', 'de-IT-x-sappada', 'not a tag'];
    expect(others.filter((tag) => textDirection(tag) !== 'ltr')).toStrictEqual([]);
  });

  it('agrees with ICU on every two-letter language', () => {
    const letters = Array.from({ length: 26 }, (_, i) => String.fromCodePoint(97 + i));
    // Avestan, long dead.
    const tags = letters.flatMap((a) => letters.map((b) => a + b)).filter((tag) => tag !== 'ae');
    const locales = tags.map(
      (tag): Intl.Locale & { textInfo?: Intl.TextInfo } => new Intl.Locale(tag),
    );
    // Node 22 has the getter only.
    const icu = locales.map((l) => (l.textInfo ?? l.getTextInfo()).direction);
    expect(tags.filter((tag, i) => textDirection(tag) !== icu[i])).toStrictEqual([]);
  });

  it('follows the script subtag, then the language, where Intl.Locale is missing', () => {
    vi.stubGlobal('Intl', Object.create(Intl, { Locale: { value: undefined } }));
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const tags = ['ar', 'he-IL', 'pa-Arab', 'ur_PK', 'ar-EG-u-nu-latn'];
    expect(tags.filter((tag) => textDirection(tag) !== 'rtl')).toStrictEqual([]);
    const others = ['en', 'ar-Latn', 'zh-Hant', '1234', 'en-US-u-nu-arab', 'en-x-arab'];
    expect(others.filter((tag) => textDirection(tag) !== 'ltr')).toStrictEqual([]);
  });
});

describe(parseAcceptLanguage, () => {
  it('lists tags by weight, keeping the header order between equal weights', () => {
    expect(parseAcceptLanguage('de-CH;q=0.5, fr;q=0.9, it ,en;Q = 0.900, pt;q=1.0')).toStrictEqual([
      'it',
      'pt',
      'fr',
      'en',
      'de-CH',
    ]);
  });

  it('drops *, q=0, weights outside RFC 9110 and empty parts', () => {
    expect(
      parseAcceptLanguage('*;q=0.8, en;q=0, , de;q=x, es;q=1.5, nl;q=0.5555, pl;q, fr;level=1'),
    ).toStrictEqual(['fr']);
    expect(parseAcceptLanguage('')).toStrictEqual([]);
    expect(parseAcceptLanguage(null)).toStrictEqual([]);
    expect(parseAcceptLanguage(undefined)).toStrictEqual([]);
  });

  it('keeps the 32 most wanted tags', () => {
    const tags = Array.from({ length: 5000 }, (_, i) => `x${i};q=0.5`);
    const kept = parseAcceptLanguage([...tags, 'it'].join(','));
    expect(kept).toHaveLength(32);
    expect(kept.slice(0, 2)).toStrictEqual(['it', 'x0']);
  });
});
