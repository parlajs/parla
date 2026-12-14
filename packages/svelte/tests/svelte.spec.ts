import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createParla } from '../src/index.ts';
import type { Catalog, Namespace } from '../src/index.ts';

import Defaults from './Defaults.svelte';
import Gate from './Gate.svelte';
import Held from './Held.svelte';
import Listed from './Listed.svelte';
import Nested from './Nested.svelte';
import { listed, page } from './page.svelte.ts';
import Parent from './Parent.svelte';
import Root from './Root.svelte';
import Shop from './Shop.svelte';
import { broken, extra, nested, shop } from './shop.ts';
import Status from './Status.svelte';
import Title from './Title.svelte';

type Loader = Namespace['load'][string];

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

const mounted: Array<Record<string, unknown>> = [];
const text = (selector: string): string | null | undefined =>
  document.querySelector(selector)?.textContent;

const shown = (): string => document.body.textContent.replaceAll(/\s+/g, ' ').trim();

function show(props: Record<string, unknown>): void {
  mounted.push(mount(Root, { target: document.body, props: { namespace: shop, ...props } }));
  flushSync();
}

describe('@parlajs/svelte', () => {
  afterEach(async () => {
    await Promise.all(mounted.splice(0).map(async (app) => unmount(app)));
    document.body.replaceChildren();
    vi.restoreAllMocks();
    Object.assign(page, { count: 0, late: false, extra: false, gate: false });
  });

  it('warns when handed an instance another copy of core made', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    show({ parla: createParla({ catalog }), child: Shop, load: [shop] });
    expect(warn).not.toHaveBeenCalled();
    const other = createParla({ catalog });
    // Without the symbol only this copy's instances have.
    show({
      parla: Object.fromEntries(Object.entries(other)) as typeof other,
      child: Shop,
      load: [shop],
    });
    expect(warn.mock.calls).toStrictEqual([
      ['[parla] this instance comes from another copy of @parlajs/core: dedupe it'],
    ]);
  });

  it('renders once ParlaLoad loads, with rich text, then switches locale in place', async () => {
    const parla = createParla({ catalog });
    show({ parla, child: Shop, load: [shop] });
    expect(text('u')).toBe('pending');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    expect(text('p')).toBe('Read <b>');
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/terms');
    const heading = document.querySelector('h1');
    const seen = new Set<string | undefined>();
    const watcher = new MutationObserver(() => {
      seen.add(document.body.textContent.replaceAll(/\s/g, ''));
    });
    watcher.observe(document.body, { childList: true, characterData: true, subtree: true });
    document.querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    watcher.disconnect();
    expect([...seen]).toStrictEqual(['NegozioLeggi<b>it']);
    expect(document.querySelector('h1')).toBe(heading);
  });

  it('ends in the locale switched to while the namespace was loading', async () => {
    const parla = createParla({ catalog: { ...catalog } });
    show({ parla, child: Shop, load: [shop] });
    await parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    expect(text('button')).toBe('it');
  });

  it('shows one locale while Svelte holds a switch back for data', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop]);
    const data = Promise.withResolvers<string>();
    page.posts = async (locale): Promise<string> =>
      locale === 'it' ? data.promise : Promise.resolve('posts');
    show({ parla, child: Held });
    await vi.waitFor(() => {
      expect(shown()).toBe('posts 0 Shop en');
    });
    await parla.switchLocale('it');
    flushSync();
    page.count = 1;
    await tick();
    page.late = true;
    await tick();
    expect(parla.locale).toBe('it');
    expect(shown()).toMatch(/^posts 1 Shop en(?: 1 Shop en)?$/);
    data.resolve('articoli');
    await vi.waitFor(() => {
      expect(shown()).toBe('articoli 1 Negozio it 1 Negozio it');
    });
  });

  it("shows a route loader's namespaces in the locale Svelte holds on screen", async () => {
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([shop]);
    const data = Promise.withResolvers<string>();
    page.posts = async (locale): Promise<string> =>
      locale === 'it' ? data.promise : Promise.resolve('posts');
    show({ parla, child: Held });
    await vi.waitFor(() => {
      expect(shown()).toBe('posts 0 Shop en');
    });
    await parla.switchLocale('it');
    flushSync();
    // The next route's loader, then its page.
    await parla.load([extra]);
    page.extra = true;
    await tick();
    expect(shown()).toBe('posts 0 Shop en Hello en');
    data.resolve('articoli');
    await vi.waitFor(() => {
      expect(shown()).toBe('articoli 0 Negozio it Ciao it');
    });
  });

  it("shows a route loader's namespaces in the locale held on screen after another root unmounts", async () => {
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([shop]);
    const data = Promise.withResolvers<string>();
    page.posts = async (locale): Promise<string> =>
      locale === 'it' ? data.promise : Promise.resolve('posts');
    show({ parla, child: Held });
    show({ parla, child: Held });
    await vi.waitFor(() => {
      expect(shown()).toBe('posts 0 Shop en posts 0 Shop en');
    });
    await parla.switchLocale('it');
    flushSync();
    await unmount(mounted.pop() as Record<string, unknown>);
    await parla.load([extra]);
    page.extra = true;
    await tick();
    expect(shown()).toBe('posts 0 Shop en Hello en');
    data.resolve('articoli');
    await vi.waitFor(() => {
      expect(shown()).toBe('articoli 0 Negozio it Ciao it');
    });
  });

  it('ParlaLoad shows no pending when a switch it mounted during lands', async () => {
    const slow: typeof extra = {
      name: 'extra',
      load: {
        en: extra.load.en,
        it: async () => {
          await new Promise((resolve) => {
            setTimeout(resolve, 100);
          });
          return extra.load.it();
        },
      },
    };
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([shop]);
    const data = Promise.withResolvers<string>();
    page.posts = async (locale): Promise<string> =>
      locale === 'it' ? data.promise : Promise.resolve('posts');
    show({ parla, child: Held });
    await vi.waitFor(() => {
      expect(shown()).toBe('posts 0 Shop en');
    });
    await parla.switchLocale('it');
    flushSync();
    await tick();
    const seen: Array<string> = [];
    const watcher = new MutationObserver(() => {
      if (seen.at(-1) !== shown()) {
        seen.push(shown());
      }
    });
    watcher.observe(document.body, { childList: true, characterData: true, subtree: true });
    listed.shown = true;
    listed.namespaces = [slow];
    page.gate = true;
    setTimeout(() => {
      data.resolve('articoli');
    }, 40);
    await vi.waitFor(() => {
      expect(shown()).toBe('articoli 0 Negozio it extra');
    });
    watcher.disconnect();
    // Pending only until it first shows them.
    expect(seen).toStrictEqual([
      'posts 0 Shop en gate',
      'articoli 0 Negozio it gate',
      'articoli 0 Negozio it extra',
    ]);
  });

  it('ParlaLoad renders pending until its namespaces load, and never at a switch', async () => {
    // A catalog of its own: instances of one catalog share what they loaded.
    const parla = createParla({ catalog: { ...catalog } });
    show({ parla, child: Gate });
    expect(text('u')).toBe('gate');
    expect(text('s')).toBeUndefined();
    await vi.waitFor(() => {
      expect(text('s')).toBe('ready');
    });
    const ready = document.querySelector('s');
    await parla.switchLocale('it');
    flushSync();
    expect(document.querySelector('s')).toBe(ready);
    expect(text('u')).toBeUndefined();
  });

  it('has a switch load what is on screen, not what was', async () => {
    const gone: typeof extra = {
      name: 'extra',
      load: { en: extra.load.en, it: vi.fn<Loader>(extra.load.it) },
    };
    const kept: typeof shop = {
      name: 'shop',
      load: { en: shop.load.en, it: vi.fn<Loader>(shop.load.it) },
    };
    const parla = createParla({ catalog: { ...catalog } });
    listed.shown = true;
    listed.namespaces = [gone];
    show({ parla, child: Listed });
    await vi.waitFor(() => {
      expect(text('s')).toBe('extra');
    });
    listed.namespaces = [kept];
    flushSync();
    expect(text('u')).toBe('gate');
    await vi.waitFor(() => {
      expect(text('s')).toBe('shop');
    });
    await parla.switchLocale('it');
    expect(
      [gone.load.it, kept.load.it].map((loader) => vi.mocked(loader).mock.calls.length),
    ).toStrictEqual([0, 1]);
  });

  it('has a switch skip what a ParlaLoad left while it downloaded', async () => {
    const held = Promise.withResolvers<undefined>();
    const late: typeof extra = {
      name: 'extra',
      load: {
        en: async () => {
          await held.promise;
          return extra.load.en();
        },
        it: vi.fn<Loader>(extra.load.it),
      },
    };
    const parla = createParla({ catalog: { ...catalog } });
    listed.shown = true;
    listed.namespaces = [late];
    // Left before its effects ran, so before it retained them.
    const app = mount(Root, { target: document.body, props: { parla, child: Listed } });
    await unmount(app);
    held.resolve(undefined);
    await vi.waitFor(() => {
      expect(parla.loaded([late])).toBeDefined();
    });
    await parla.switchLocale('it');
    expect(late.load.it).not.toHaveBeenCalled();
  });

  it('has a switch skip what a useParla read before its component left', async () => {
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([shop]);
    const italian = vi.spyOn(shop.load, 'it');
    show({ parla, child: Title });
    expect(text('h1')).toBe('Shop');
    await Promise.all(mounted.splice(0).map(async (app) => unmount(app)));
    await parla.switchLocale('it');
    expect(italian).not.toHaveBeenCalled();
  });

  it('ParlaLoad hands a failed download to the boundary', async () => {
    show({ parla: createParla({ catalog }), child: Gate, namespace: broken });
    await vi.waitFor(() => {
      expect(text('em')).toBe('offline');
    });
  });

  it('useParla names what nothing loaded, in the boundary', () => {
    show({ parla: createParla({ catalog: { ...catalog } }), child: Shop });
    expect(text('em')).toBe(
      '[parla] "shop" is not loaded for "en": load it in the route\'s loader, or in a <ParlaLoad> above this component',
    );
  });

  it('useParla names every namespace nothing loaded', () => {
    show({ parla: createParla({ catalog: { ...catalog } }), child: Parent });
    expect(text('em')).toBe(
      '[parla] "shop", "extra" are not loaded for "en": load them in the route\'s loader, or in a <ParlaLoad> above this component',
    );
  });

  it('passes a `t` of several namespaces down', async () => {
    const parla = createParla({ catalog });
    show({ parla, child: Parent, load: [shop, extra] });
    await vi.waitFor(() => {
      expect(text('b')).toBe('Hello Shop');
    });
    await parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('b')).toBe('Ciao Negozio');
    });
  });

  it('unsubscribes when unmounted', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop]);
    const left = vi.fn<() => void>();
    // A spy, not a copy: core warns of an instance it did not make.
    const { subscribe } = parla;
    vi.spyOn(parla, 'subscribe').mockImplementation((listener) => {
      const unsubscribe = subscribe(listener);
      return (): void => {
        left();
        unsubscribe();
      };
    });
    show({ parla, child: Title });
    expect(left).not.toHaveBeenCalled();
    await Promise.all(mounted.splice(0).map(async (app) => unmount(app)));
    await vi.waitFor(() => {
      expect(left).toHaveBeenCalledTimes(1);
    });
  });

  it('useLocale reports a pending switch, then why it failed', async () => {
    const gate = Promise.withResolvers<undefined>();
    const flaky: typeof shop = {
      name: 'shop',
      load: {
        en: shop.load.en,
        it: async () => {
          await gate.promise;
          throw new Error('offline');
        },
      },
    };
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([flaky]);
    show({ parla, child: Status });
    expect(text('s')).toBe('undefined');
    const switching = parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('s')).toBe('pending');
    });
    gate.resolve(undefined);
    await expect(switching).rejects.toThrow('offline');
    flushSync();
    expect(text('s')).toBe('offline');
  });

  it('explains a missing provider', () => {
    show({ child: Title });
    expect(text('em')).toMatch(/ParlaProvider/);
  });

  it('renders a tag inside a tag', async () => {
    const t = await createParla({ catalog }).load([nested]);
    mounted.push(mount(Nested, { target: document.body, props: { t } }));
    flushSync();
    expect(text('p')).toBe('Hi bold here and Ann!');
    expect(text('p > b > a[href="/x"]')).toBe('here');
    expect(text('p > b > i')).toBe('Ann');
    // A snippet that only renders its children leaves a list inside the list.
    expect(text('p + p')).toBe('Hi bold here and Ann!');
    expect(text('p + p > a[href="/x"]')).toBe('here');
  });

  it('renders default markup from a snippet', async () => {
    mounted.push(mount(Defaults, { target: document.body, props: { catalog } }));
    await vi.waitFor(() => {
      expect(text('p > b')).toBe('bold here and Ann');
    });
  });
});
