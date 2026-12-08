import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive, Suspense } from 'vue';
import type { App, Component, PropType, VNode } from 'vue';
import { renderToString } from 'vue/server-renderer';

import { createParla, ParlaLoad, ParlaProvider, useLocale, useParla } from '../src/index.ts';
import type { Catalog, Namespace, NamespaceKind, Parla, Translations } from '../src/index.ts';

type Loader = Namespace['load'][string];

interface ShopMessages<Node> {
  title: () => string;
  terms: (params: { name: string; link: (children: Node) => Node }) => Node;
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
    h(ParlaProvider, { parla }, () =>
      h(ParlaLoad, { namespaces: [namespace] }, { default: () => h(Heading), fallback }),
    ),
  );
  apps.push(app);
  return { app, parla };
}
const text = (selector: string): string | null | undefined =>
  document.querySelector(selector)?.textContent;

// Loads `shop` in a `<ParlaLoad>`, or renders `child` bare.
function appOf(parla: Parla, child: Component, { gate = true } = {}): App {
  const app = createApp(() =>
    h(ParlaProvider, { parla }, () =>
      gate
        ? h(
            ParlaLoad,
            { namespaces: [shop] },
            { default: () => h(child), fallback: () => h('u', 'loading') },
          )
        : h(child),
    ),
  );
  apps.push(app);
  return app;
}

describe('@parlajs/vue', () => {
  afterEach(() => {
    for (const app of apps.splice(0)) {
      app.unmount();
    }
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('warns when handed an instance another copy of core made', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const Empty = defineComponent({ setup: () => (): null => null });
    appOf(createParla({ catalog }), Empty).mount(document.createElement('div'));
    // As `data()` or `reactive({ parla })` hands it on.
    appOf(reactive(createParla({ catalog })), Empty).mount(document.createElement('div'));
    expect(warn).not.toHaveBeenCalled();
    appOf({ ...createParla({ catalog }) }, Empty).mount(document.createElement('div'));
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
    const app = appOf(parla, Heading, { gate: false });
    app.mount(document.body);
    expect(left).not.toHaveBeenCalled();
    app.unmount();
    apps.length = 0;
    expect(left).toHaveBeenCalledTimes(1);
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

  it('shows a locale switched to while a Suspense around the provider waits', async () => {
    const info = vi.spyOn(console, 'info').mockReturnValue();
    const parla = createParla({ catalog });
    await parla.load([shop]);
    const data = Promise.withResolvers<string>();
    const Slow = defineComponent({
      async setup() {
        const value = await data.promise;
        return (): VNode => h('s', value);
      },
    });
    const app = createApp(() =>
      h(Suspense, null, {
        default: () => h(ParlaProvider, { parla }, () => [h(Heading), h(Slow)]),
      }),
    );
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

  it('explains a missing provider', () => {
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
    expect(errors).toHaveLength(1);
    expect(String(errors[0])).toMatch(/ParlaProvider/);
  });
});
