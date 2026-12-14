import type { Catalog, Markup, Namespace, NamespaceKind } from '@parlajs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  onErrorCaptured,
  shallowRef,
  Suspense,
} from 'vue';
import type { App, Component, PropType, VNode } from 'vue';
import { renderToString } from 'vue/server-renderer';

import { createParla, ParlaLoad, useLocale, useParla } from '../src/index.ts';
import type { Parla, Translations } from '../src/index.ts';
import { install } from '../src/install.ts';

type Loader = Namespace['load'][string];

interface ShopMessages<Node> {
  title: () => string;
  terms: (params: { name: string; link: Markup<Node> }) => Node;
}
interface ShopKind extends NamespaceKind {
  readonly messages: ShopMessages<this['node']>;
}

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

async function wait(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const shopIn =
  (title: string, read: string): Loader =>
  async () => {
    await wait(10);
    return {
      default: ($) => ({
        title: () => title,
        terms: (p: Record<string, unknown>) => $.rich([read, $.tag(p, 'link', [$.str(p['name'])])]),
      }),
    };
  };
const shop: Namespace<'shop', ShopKind, 'en' | 'it'> = {
  name: 'shop',
  load: { en: shopIn('Shop', 'Read '), it: shopIn('Negozio', 'Leggi ') },
};
const offline: Loader = async () => {
  await wait(10);
  throw new Error('offline');
};
const broken: typeof shop = { name: 'shop', load: { en: offline, it: offline } };

// A template, as an SFC's: `t` unwraps, rich text renders through `<component :is>`.
const Shop = defineComponent({
  setup() {
    const { locale, locales, switchLocale } = useLocale();
    const { t } = useParla([shop]);
    const terms = (): unknown =>
      t.shop.terms({ name: '<b>', link: (c) => h('a', { href: '/terms' }, [c]) });
    return { t, terms, locale, locales, switchLocale };
  },
  template: `<h1>{{ t.shop.title() }}</h1><p><component :is="terms" /></p>
    <button @click="switchLocale(locales.find((l) => l !== locale))">{{ locale }}</button>`,
});

const Heading = defineComponent({
  setup: () => useParla([shop]),
  template: '<h1>{{ t.shop.title() }}</h1>',
});

const Title = defineComponent({
  props: { t: { type: Object as PropType<Translations<typeof shop>>, required: true } },
  setup: (props) => (): VNode => h('b', props.t.shop.title()),
});
const Parent = defineComponent({
  setup() {
    const { t } = useParla([shop]);
    return (): VNode => h(Title, { t });
  },
});

const apps: Array<App> = [];

// A catalog of its own: instances of one catalog share what they loaded.
function gated(
  namespace: typeof shop,
  fallback = (): VNode => h('u', 'gate'),
): { app: App; parla: Parla } {
  const parla = createParla({ catalog: { ...catalog } });
  const app = createApp(() =>
    h(ParlaLoad, { namespaces: [namespace] }, { default: () => h(Heading), fallback }),
  ).use(parla);
  apps.push(app);
  return { app, parla };
}
const text = (selector: string): string | null | undefined =>
  document.querySelector(selector)?.textContent;

// Loads `shop` in a `<ParlaLoad>`, or renders `child` bare.
function appOf(parla: Parla, child: Component, { gate = true } = {}): App {
  const app = createApp(() =>
    gate
      ? h(
          ParlaLoad,
          { namespaces: [shop] },
          { default: () => h(child), fallback: () => h('u', 'loading') },
        )
      : h(child),
  ).use(parla);
  apps.push(app);
  return app;
}

// Called on each unsubscribe. A spy, not a copy: core warns of an instance it did not make.
function spyOnLeave(parla: Parla): Mock<() => void> {
  const left = vi.fn<() => void>();
  const { subscribe } = parla;
  vi.spyOn(parla, 'subscribe').mockImplementation((listener) => {
    const unsubscribe = subscribe(listener);
    return (): void => {
      left();
      unsubscribe();
    };
  });
  return left;
}

describe('@parlajs/vue', () => {
  afterEach(() => {
    for (const app of apps.splice(0)) {
      app.unmount();
    }
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('warns when installed with an instance another copy of core made', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    apps.push(createApp(() => null).use(createParla({ catalog })));
    expect(warn).not.toHaveBeenCalled();
    const app = createApp(() => null);
    const other = createParla({ catalog });
    // Without the symbol only this copy's instances have.
    install(app, Object.fromEntries(Object.entries(other)) as typeof other);
    expect(warn.mock.calls).toStrictEqual([
      ['[parla] this instance comes from another copy of @parlajs/core: dedupe it'],
    ]);
  });

  it('renders once ParlaLoad loads, with rich text, then switches locale in place', async () => {
    const parla = createParla({ catalog });
    appOf(parla, Shop).mount(document.body);
    expect(text('u')).toBe('loading');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    expect(text('p')).toBe('Read <b>');
    expect(document.querySelector('a')?.getAttribute('href')).toBe('/terms');
    const heading = document.querySelector('h1');
    const seen: Array<string | null> = [];
    const watcher = new MutationObserver(() => {
      seen.push(document.body.textContent);
    });
    watcher.observe(document.body, { childList: true, characterData: true, subtree: true });
    document.querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    watcher.disconnect();
    expect(new Set(seen.map((s) => s?.replaceAll(/\s/g, '')))).toStrictEqual(
      new Set(['NegozioLeggi<b>it']),
    );
    expect(document.querySelector('h1')).toBe(heading);
  });

  it('ends in the locale switched to while the namespace was loading', async () => {
    const parla = createParla({ catalog });
    appOf(parla, Shop).mount(document.body);
    await parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    expect(text('button')).toBe('it');
  });

  it('passes `t` down typed', async () => {
    const parla = createParla({ catalog });
    appOf(parla, Parent).mount(document.body);
    await vi.waitFor(() => {
      expect(text('b')).toBe('Shop');
    });
    await parla.switchLocale('it');
    await nextTick();
    expect(text('b')).toBe('Negozio');
  });

  it('useParla names what nothing loaded, in the error handler', () => {
    const app = appOf(
      createParla({ catalog: { ...catalog } }),
      defineComponent({ setup: () => useParla([shop]), template: '<s />' }),
      { gate: false },
    );
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    expect(errors).toStrictEqual([
      new Error(
        '[parla] "shop" is not loaded for "en": load it in the route\'s loader, or in a <ParlaLoad> above this component',
      ),
    ]);
  });

  it('useParla names every namespace nothing loaded', () => {
    const notes = { ...shop, name: 'notes' } as unknown as Namespace<
      'notes',
      ShopKind,
      'en' | 'it'
    >;
    const app = appOf(
      createParla({ catalog: { ...catalog } }),
      defineComponent({ setup: () => useParla([shop, notes]), template: '<s />' }),
      { gate: false },
    );
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    expect(errors).toStrictEqual([
      new Error(
        '[parla] "shop", "notes" are not loaded for "en": load them in the route\'s loader, or in a <ParlaLoad> above this component',
      ),
    ]);
  });

  it('ParlaLoad shows its fallback until its namespaces load, without Suspense, and never at a switch', async () => {
    const fallback = vi.fn<() => VNode>(() => h('u', 'gate'));
    const { app, parla } = gated(shop, fallback);
    app.mount(document.body);
    expect(text('u')).toBe('gate');
    expect(text('i')).toBeUndefined();
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    fallback.mockClear();
    await parla.switchLocale('it');
    await nextTick();
    expect(text('h1')).toBe('Negozio');
    expect(fallback).not.toHaveBeenCalled();
  });

  it('ParlaLoad follows and retains its namespaces as they change, showing the fallback meanwhile', async () => {
    const before: typeof shop = {
      name: 'shop',
      load: { en: shop.load.en, it: vi.fn<Loader>(shop.load.it) },
    };
    const notes = {
      name: 'notes',
      load: { en: shopIn('Notes', ''), it: shopIn('Note', '') },
    } as Namespace<'notes', ShopKind, 'en' | 'it'>;
    const parla = createParla({ catalog: { ...catalog } });
    const list = shallowRef<ReadonlyArray<Namespace>>([before]);
    const app = createApp(() =>
      h(
        ParlaLoad,
        { namespaces: list.value },
        { default: () => h('s', list.value[0]?.name), fallback: () => h('u', 'gate') },
      ),
    ).use(parla);
    apps.push(app);
    app.mount(document.body);
    await vi.waitFor(() => {
      expect(text('s')).toBe('shop');
    });
    list.value = [notes];
    await nextTick();
    expect(text('u')).toBe('gate');
    await vi.waitFor(() => {
      expect(text('s')).toBe('notes');
    });
    await parla.switchLocale('it');
    await nextTick();
    // The switch loaded what is shown now, and only that.
    expect(text('s')).toBe('notes');
    expect(before.load.it).not.toHaveBeenCalled();
  });

  it('has a switch load what is on screen, not what was', async () => {
    const gone: typeof shop = {
      name: 'shop',
      load: { en: shop.load.en, it: vi.fn<Loader>(shop.load.it) },
    };
    const Gone = defineComponent({
      setup: () => useParla([gone]),
      template: '<h1>{{ t.shop.title() }}</h1>',
    });
    const parla = createParla({ catalog: { ...catalog } });
    const shown = shallowRef(true);
    const app = createApp(() =>
      shown.value ? h(ParlaLoad, { namespaces: [gone] }, { default: () => h(Gone) }) : null,
    ).use(parla);
    apps.push(app);
    app.mount(document.body);
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    shown.value = false;
    await nextTick();
    await parla.switchLocale('it');
    expect(gone.load.it).not.toHaveBeenCalled();
  });

  it("renders a page after a switch, with what its route's loader loaded before the last page left", async () => {
    const parla = createParla({ catalog: { ...catalog } });
    const page = shallowRef<'last' | 'none' | 'next'>('last');
    const app = createApp(() => {
      if (page.value === 'last') {
        return h(ParlaLoad, { namespaces: [shop] }, { default: () => h(Heading) });
      }
      return page.value === 'next' ? h(Heading) : null;
    }).use(parla);
    apps.push(app);
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    // The next route's loader, then the last page leaves; the next mounts after a switch.
    await parla.load([shop]);
    page.value = 'none';
    await nextTick();
    await parla.switchLocale('it');
    page.value = 'next';
    await nextTick();
    expect([text('h1'), errors]).toStrictEqual(['Negozio', []]);
  });

  it("renders a page after a switch, with what its route's loader loaded, though the last page left during it", async () => {
    const held = Promise.withResolvers<undefined>();
    const slow: typeof shop = {
      name: 'shop',
      load: {
        en: shop.load.en,
        it: async () => {
          await held.promise;
          return shop.load.it();
        },
      },
    };
    const Page = defineComponent({
      setup: () => useParla([slow]),
      template: '<h1>{{ t.shop.title() }}</h1>',
    });
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([slow]);
    const page = shallowRef<'last' | 'none' | 'next'>('last');
    const app = createApp(() => (page.value === 'none' ? null : h(Page))).use(parla);
    apps.push(app);
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    // The next route's loader; the last page leaves while the switch downloads, notified pending.
    await parla.load([slow]);
    const switching = parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(parla.pending).toBe(true);
    });
    await nextTick();
    page.value = 'none';
    await nextTick();
    held.resolve(undefined);
    await expect(switching).resolves.toBe(true);
    page.value = 'next';
    await nextTick();
    expect([text('h1'), errors]).toStrictEqual(['Negozio', []]);
  });

  it('ParlaLoad renders its namespaces on a server, without Suspense', async () => {
    const html = await renderToString(gated(shop).app);
    apps.length = 0;
    expect(html).toContain('<h1>Shop</h1>');
  });

  it('ParlaLoad hands a failed download to the error handler', async () => {
    const { app } = gated(broken);
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    await vi.waitFor(() => {
      expect(errors).toStrictEqual([new Error('offline')]);
    });
    expect(text('u')).toBe('gate');
  });

  it('ParlaLoad reports no failure of a locale it no longer shows', async () => {
    const late: typeof shop = {
      name: 'shop',
      load: {
        en: async () => {
          await wait(40);
          throw new Error('offline');
        },
        it: shop.load.it,
      },
    };
    const Late = defineComponent({
      setup: () => useParla([late]),
      template: '<h1>{{ t.shop.title() }}</h1>',
    });
    const parla = createParla({ catalog: { ...catalog } });
    const app = createApp(() => h(ParlaLoad, { namespaces: [late] }, { default: () => h(Late) }));
    apps.push(app.use(parla));
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    await parla.switchLocale('it');
    await nextTick();
    expect(text('h1')).toBe('Negozio');
    await wait(50);
    expect(errors).toStrictEqual([]);
  });

  it('switches while a ParlaLoad shows its failed download', async () => {
    const down = { name: 'down', load: { en: offline, it: offline } } as Namespace<
      'down',
      ShopKind,
      'en' | 'it'
    >;
    const parla = createParla({ catalog: { ...catalog } });
    const app = createApp(() => [
      h(ParlaLoad, { namespaces: [shop] }, { default: () => h(Heading) }),
      h(ParlaLoad, { namespaces: [down] }, { default: () => h('s') }),
    ]).use(parla);
    apps.push(app);
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    await vi.waitFor(() => {
      expect([text('h1'), errors]).toStrictEqual(['Shop', [new Error('offline')]]);
    });
    await expect(parla.switchLocale('it')).resolves.toBe(true);
    await nextTick();
    expect(text('h1')).toBe('Negozio');
  });

  it('ParlaLoad downloads a failed namespace again for a new locale, not at a re-render', async () => {
    let attempts = 0;
    const held = Promise.withResolvers<undefined>();
    const down = {
      name: 'down',
      load: {
        en: async () => {
          attempts += 1;
          return offline();
        },
        it: async () => {
          await held.promise;
          return shop.load.it();
        },
      },
    } as Namespace<'down', ShopKind, 'en' | 'it'>;
    const parla = createParla({ catalog: { ...catalog } });
    const app = createApp({
      setup() {
        const { pending } = useLocale();
        // A new array at each render, as a template's.
        return (): Array<VNode> => [
          h('i', String(pending.value)),
          h(ParlaLoad, { namespaces: [down] }, { default: () => h('s') }),
        ];
      },
    });
    apps.push(app.use(parla));
    const errors: Array<unknown> = [];
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.body);
    await vi.waitFor(() => {
      expect(errors).toHaveLength(1);
    });
    // `pending` re-renders the tree.
    const switching = parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(parla.pending).toBe(true);
    });
    await nextTick();
    expect([text('i'), attempts]).toStrictEqual(['true', 1]);
    held.resolve(undefined);
    await switching;
    await vi.waitFor(() => {
      expect(document.querySelector('s')).not.toBeNull();
    });
    expect([attempts, errors]).toStrictEqual([1, [new Error('offline')]]);
  });

  it('ParlaLoad downloads a failed namespace once, though the parent showing it passes a new array', async () => {
    let attempts = 0;
    const down = {
      name: 'down',
      load: {
        en: async () => {
          attempts += 1;
          return offline();
        },
        it: offline,
      },
    } as Namespace<'down', ShopKind, 'en' | 'it'>;
    const Page = defineComponent({
      components: { ParlaLoad },
      setup() {
        const failure = shallowRef<Error>();
        onErrorCaptured((error) => {
          failure.value = error;
          return false;
        });
        return { failure, down };
      },
      template:
        '<em v-if="failure">{{ failure.message }}</em><ParlaLoad :namespaces="[down]"><s /></ParlaLoad>',
    });
    const app = createApp(Page).use(createParla({ catalog: { ...catalog } }));
    apps.push(app);
    app.mount(document.body);
    await vi.waitFor(() => {
      expect(text('em')).toBe('offline');
    });
    await wait(100);
    expect(attempts).toBe(1);
  });

  it('keeps the locale where a namespace still downloading fails for the switch', async () => {
    const failing: typeof shop = {
      name: 'shop',
      load: {
        en: async () => {
          await wait(20);
          return shop.load.en();
        },
        it: async () => {
          await wait(5);
          throw new Error('offline');
        },
      },
    };
    const shown: typeof shop = {
      name: 'shop',
      load: {
        en: shop.load.en,
        it: async () => {
          await wait(40);
          return shop.load.it();
        },
      },
    };
    const show = (ns: typeof shop, tag: string): Component =>
      defineComponent({
        setup() {
          const { t } = useParla([ns]);
          return (): VNode => h(tag, t.shop.title());
        },
      });
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([shown]);
    const app = createApp(() => [
      h(show(shown, 'i')),
      h(
        ParlaLoad,
        { namespaces: [failing] },
        { default: () => h(show(failing, 'b')), fallback: () => 'gate' },
      ),
    ]).use(parla);
    apps.push(app);
    app.mount(document.body);
    await expect(parla.switchLocale('it')).rejects.toThrow('offline');
    expect(parla.locale).toBe('en');
    // Rejected before `failing` loaded in `en`.
    await vi.waitFor(() => {
      expect(document.body.textContent).toBe('ShopShop');
    });
  });

  it('unsubscribes when unmounted', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop]);
    const left = spyOnLeave(parla);
    // Two composables in `Shop`, one subscription for the app.
    const app = appOf(parla, Shop, { gate: false });
    app.mount(document.body);
    expect(parla.subscribe).toHaveBeenCalledTimes(1);
    expect(left).not.toHaveBeenCalled();
    app.unmount();
    apps.length = 0;
    expect(left).toHaveBeenCalledTimes(1);
  });

  it('subscribes when installed after mount, and leaves at unmount', () => {
    const parla = createParla({ catalog });
    const left = spyOnLeave(parla);
    const app = createApp(() => h('i'));
    app.mount(document.body);
    app.use(parla);
    expect(parla.subscribe).toHaveBeenCalledTimes(1);
    app.unmount();
    expect(left).toHaveBeenCalledTimes(1);
  });

  it('leaves no listener when mount throws', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const parla = createParla({ catalog });
    const left = spyOnLeave(parla);
    const Broken = defineComponent({
      setup() {
        throw new Error('broken');
      },
    });
    const app = createApp(Broken).use(parla);
    expect(() => app.mount(document.body)).toThrow('broken');
    expect(left).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(
      /^\[Vue warn\]: Unhandled error during execution of setup function/,
    );
  });

  it('renders on a server through ParlaLoad, without Suspense', async () => {
    const html = await renderToString(appOf(createParla({ catalog, locale: 'it' }), Shop));
    apps.length = 0;
    expect(html).toContain('<h1>Negozio</h1>');
    expect(html).toContain('<a href="/terms">&lt;b&gt;</a>');
  });

  it('leaves no listener after rendering on a server', async () => {
    const parla = createParla({ catalog });
    const listeners = new Set<() => void>();
    vi.spyOn(parla, 'subscribe').mockImplementation((listener) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    });
    for (let i = 0; i < 3; i += 1) {
      // oxlint-disable-next-line no-await-in-loop -- one request after another
      await renderToString(appOf(parla, Shop));
    }
    apps.length = 0;
    expect(listeners.size).toBe(0);
  });

  it.each([['ParlaLoad'], ['useParla']])(
    '%s keeps nothing for switches after rendering on a server',
    async (reader) => {
      const kept: typeof shop = {
        name: 'shop',
        load: { en: shop.load.en, it: vi.fn<Loader>(shop.load.it) },
      };
      const Kept = defineComponent({
        setup: () => useParla([kept]),
        template: '<h1>{{ t.shop.title() }}</h1>',
      });
      const parla = createParla({ catalog: { ...catalog } });
      await parla.load([kept]);
      // Ends what the load kept.
      parla.retain([kept])();
      // An instance reused across renders, as a static build renders a page per locale.
      const app = createApp(() =>
        reader === 'ParlaLoad' ? h(ParlaLoad, { namespaces: [kept] }) : h(Kept),
      ).use(parla);
      await expect(renderToString(app)).resolves.toBe(
        reader === 'ParlaLoad' ? '<!---->' : '<h1>Shop</h1>',
      );
      await parla.switchLocale('it');
      expect(kept.load.it).not.toHaveBeenCalled();
    },
  );

  it('shows a locale switched to while a Suspense waits', async () => {
    const info = vi.spyOn(console, 'info').mockReturnValue();
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([shop]);
    // Only what the waiting tree retains has the switch load it.
    parla.retain([shop])();
    const data = Promise.withResolvers<string>();
    const Slow = defineComponent({
      async setup() {
        const value = await data.promise;
        return (): VNode => h('s', value);
      },
    });
    const app = createApp(() =>
      h(Suspense, null, { default: () => h('div', [h(Heading), h(Slow)]) }),
    ).use(parla);
    apps.push(app);
    app.mount(document.body);
    await parla.switchLocale('it');
    data.resolve('late');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    // Vue's own notice, once per process, for any app that uses Suspense.
    expect(info.mock.calls).toStrictEqual([
      ['<Suspense> is an experimental feature and its API will likely change.'],
    ]);
  });

  it('useLocale under runWithContext, as a store or a guard calls it, follows a switch', async () => {
    const parla = createParla({ catalog });
    let store: ReturnType<typeof useLocale> | undefined;
    // A root that reads the store's locale, and no Parla function of its own.
    const app = createApp(() => h('i', store?.locale.value)).use(parla);
    apps.push(app);
    store = app.runWithContext(() => useLocale());
    app.mount(document.body);
    expect(text('i')).toBe('en');
    await parla.switchLocale('it');
    await nextTick();
    expect(text('i')).toBe('it');
  });

  it('shows a switch made before mount, to what a store read before it', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop]);
    let store: ReturnType<typeof useLocale> & ReturnType<typeof useParla<[typeof shop]>>;
    const app = createApp(() => h('i', `${store.locale.value} ${store.t.shop.title()}`)).use(parla);
    apps.push(app);
    store = app.runWithContext(() => ({ ...useLocale(), ...useParla([shop]) }));
    expect(`${store.locale.value} ${store.t.shop.title()}`).toBe('en Shop');
    await parla.switchLocale('it');
    app.mount(document.body);
    expect(text('i')).toBe('it Negozio');
  });

  it('follows a switch in a functional component', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop]);
    const Functional = (): VNode => h('h1', useParla([shop]).t.shop.title());
    appOf(parla, Functional, { gate: false }).mount(document.body);
    await parla.switchLocale('it');
    await nextTick();
    expect(text('h1')).toBe('Negozio');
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
    const Status = defineComponent({
      setup: () => useLocale(),
      template: `<s>{{ pending ? 'pending' : String(error?.message) }}</s>`,
    });
    appOf(parla, Status, { gate: false }).mount(document.body);
    expect(text('s')).toBe('undefined');
    const switching = parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('s')).toBe('pending');
    });
    gate.resolve(undefined);
    await expect(switching).rejects.toThrow('offline');
    await nextTick();
    expect(text('s')).toBe('offline');
  });

  it('explains a missing plugin', () => {
    const errors: Array<unknown> = [];
    const app = createApp(
      // `render`, not setup's: one that fails returns none.
      defineComponent({
        setup: () => {
          useParla([shop]);
        },
        render: (): null => null,
      }),
    );
    apps.push(app);
    // Vue warns of an error nothing handles.
    app.config.errorHandler = (error): void => {
      errors.push(error);
    };
    app.mount(document.createElement('div'));
    expect(errors).toStrictEqual([new Error('[parla] install it in the app: app.use(parla)')]);
  });
});
