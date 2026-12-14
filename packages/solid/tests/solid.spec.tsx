import type { Catalog, Namespace, NamespaceKind } from '@parlajs/core';
import { render } from '@solidjs/web';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Errored, flush, Loading, Show } from 'solid-js';
import type { Element } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createParla, ParlaLoad, ParlaProvider, useLocale, useParla } from '../src/index.ts';
import type { Parla, Translations } from '../src/index.ts';

type Loader = Namespace['load'][string];

// What `parla build` would generate for these namespaces.
interface ShopMessages<Node> {
  title: () => string;
  terms: (params: { name: string; link: (children: Node) => Node }) => Node;
}
interface ShopKind extends NamespaceKind {
  readonly messages: ShopMessages<this['node']>;
}
interface ExtraKind extends NamespaceKind {
  readonly messages: { hello: () => string };
}

async function nextTask(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 10);
  });
}

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

const shopIn =
  (title: string, read: string, terms: string): Loader =>
  async () => {
    await nextTask();
    return {
      default: ($) => ({
        title: () => title,
        terms: (p: Record<string, unknown>) =>
          $.rich([read, $.tag(p, 'link', [terms, $.str(p['name'])])]),
      }),
    };
  };
const shop: Namespace<'shop', ShopKind, 'en' | 'it'> = {
  name: 'shop',
  load: {
    en: shopIn('Shop', 'Read the ', 'terms'),
    it: shopIn('Negozio', 'Leggi i ', 'termini'),
  },
};

const helloIn =
  (hello: string): Loader =>
  async () => {
    await nextTask();
    return { default: () => ({ hello: () => hello }) };
  };
const extra: Namespace<'extra', ExtraKind, 'en' | 'it'> = {
  name: 'extra',
  load: { en: helloIn('Hello'), it: helloIn('Ciao') },
};

const offline: Loader = async () => {
  await nextTask();
  throw new Error('offline');
};
// Built for English only, in an app that also speaks Italian.
const english = { name: 'english', load: { en: offline } } as Namespace<'english', ExtraKind>;

const bodies = vi.fn<() => void>();

function Shop(): JSX.Element {
  bodies();
  const { t } = useParla([shop]);
  const { locale, locales, switchLocale } = useLocale();
  return (
    <div>
      <h1>{t.shop.title()}</h1>
      <p>{t.shop.terms({ name: '<b>', link: (children) => <a href="/terms">{children}</a> })}</p>
      <button
        type="button"
        onClick={() => {
          void switchLocale(locales().find((l) => l !== locale()) ?? locale());
        }}>
        {locale()}
      </button>
    </div>
  );
}

// A child demands the namespaces it reads; a parent's wider `t` satisfies it.
function Hello(props: { readonly t: Translations<typeof extra> }): JSX.Element {
  return <span>{props.t.extra.hello()}</span>;
}

function Greeting(): JSX.Element {
  const { t } = useParla([shop, extra]);
  return (
    <h1>
      <Hello t={t} /> {t.shop.title()}
    </h1>
  );
}

function English(): JSX.Element {
  const { t } = useParla([english]);
  return <span>{t.english.hello()}</span>;
}

function Status(): JSX.Element {
  const { pending, error } = useLocale();
  return <s>{pending() ? 'pending' : String((error() as Error | undefined)?.message)}</s>;
}

const roots: Array<() => void> = [];
const root = (): HTMLElement => document.body;
const text = (selector: string): string | null | undefined =>
  root().querySelector(selector)?.textContent;

function mount(parla: Parla, children: () => Element): () => void {
  const dispose = render(
    () => (
      <ParlaProvider parla={parla}>
        <Errored fallback={(error) => <em>{(error() as Error).message}</em>}>
          <Loading fallback={<i>loading</i>}>{children()}</Loading>
        </Errored>
      </ParlaProvider>
    ),
    root(),
  );
  roots.push(dispose);
  flush();
  return dispose;
}

describe('@parlajs/solid', () => {
  afterEach(() => {
    for (const dispose of roots.splice(0)) {
      dispose();
    }
    root().replaceChildren();
    bodies.mockReset();
    vi.restoreAllMocks();
  });

  it('warns when handed an instance another copy of core made', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    mount(createParla({ catalog }), () => <i />);
    expect(warn).not.toHaveBeenCalled();
    const other = createParla({ catalog });
    // Without the symbol only this copy's instances have.
    mount(Object.fromEntries(Object.entries(other)) as typeof other, () => <i />);
    expect(warn.mock.calls).toStrictEqual([
      ['[parla] this instance comes from another copy of @parlajs/core: dedupe it'],
    ]);
  });

  it('waits until the namespace loads, renders rich text, then switches locale in place', async () => {
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    const parla = createParla({ catalog });
    mount(parla, () => <Shop />);
    expect(text('i')).toBe('loading');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Shop');
    });
    expect(text('i')).toBeUndefined();
    expect(text('p')).toBe('Read the terms<b>');
    expect(root().querySelector('a')?.getAttribute('href')).toBe('/terms');

    const heading = root().querySelector('h1');
    const seen = new Set<string | null>();
    const watch = new MutationObserver(() => {
      seen.add(root().textContent);
    });
    watch.observe(root(), { childList: true, characterData: true, subtree: true });
    root().querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Negozio');
    });
    watch.disconnect();
    expect(text('p')).toBe('Leggi i termini<b>');
    expect(text('button')).toBe('it');
    // The whole tree switched at once, without the fallback.
    expect([...seen]).toStrictEqual(['NegozioLeggi i termini<b>it']);
    // Fine-grained: the component ran once and its element stayed.
    expect(root().querySelector('h1')).toBe(heading);
    expect(bodies).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('never waits for namespaces loaded ahead, and passes `t` down typed', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop, extra]);
    mount(parla, () => <Greeting />);
    expect(text('h1')).toBe('Hello Shop');
    await parla.switchLocale('it');
    flush();
    expect(text('h1')).toBe('Ciao Negozio');
  });

  it('ParlaLoad shows its fallback until all its namespaces load, and never at a switch', async () => {
    // A catalog of its own: instances of one catalog share what they loaded.
    const parla = createParla({ catalog: { ...catalog } });
    mount(parla, () => (
      <ParlaLoad namespaces={[shop, extra]} fallback={<u>gate</u>}>
        <Greeting />
      </ParlaLoad>
    ));
    expect(text('u')).toBe('gate');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Hello Shop');
    });
    const heading = root().querySelector('h1');
    const seen = new Set<string | null>();
    const watch = new MutationObserver(() => {
      seen.add(root().textContent);
    });
    watch.observe(root(), { childList: true, characterData: true, subtree: true });
    await parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('h1')).toBe('Ciao Negozio');
    });
    watch.disconnect();
    expect([...seen]).toStrictEqual(['Ciao Negozio']);
    expect(root().querySelector('h1')).toBe(heading);
  });

  it('ParlaLoad follows and retains its namespaces as they change, showing the fallback meanwhile', async () => {
    const before: typeof extra = {
      name: 'extra',
      load: { en: extra.load.en, it: vi.fn<Loader>(extra.load.it) },
    };
    const parla = createParla({ catalog: { ...catalog } });
    const [list, setList] = createSignal<ReadonlyArray<Namespace>>([before]);
    mount(parla, () => (
      <ParlaLoad namespaces={list()} fallback={<u>gate</u>}>
        <s>{list()[0]?.name}</s>
      </ParlaLoad>
    ));
    await vi.waitFor(() => {
      expect(text('s')).toBe('extra');
    });
    setList([shop]);
    flush();
    expect(text('u')).toBe('gate');
    await vi.waitFor(() => {
      expect(text('s')).toBe('shop');
    });
    await parla.switchLocale('it');
    // The switch loaded what is shown now, and only that.
    expect(parla.loaded([shop], 'it')).toBeDefined();
    expect(before.load.it).not.toHaveBeenCalled();
  });

  it('has a switch load what is on screen, not what was', async () => {
    const gone: typeof extra = {
      name: 'extra',
      load: { en: extra.load.en, it: vi.fn<Loader>(extra.load.it) },
    };
    const parla = createParla({ catalog: { ...catalog } });
    const [shown, setShown] = createSignal(true);
    mount(parla, () => (
      <Show when={shown()}>
        <ParlaLoad namespaces={[gone]}>
          <s>shown</s>
        </ParlaLoad>
      </Show>
    ));
    await vi.waitFor(() => {
      expect(text('s')).toBe('shown');
    });
    setShown(false);
    flush();
    await parla.switchLocale('it');
    expect(gone.load.it).not.toHaveBeenCalled();
  });

  it('has a switch skip what a tree left while it downloaded', async () => {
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
    const [shown, setShown] = createSignal(true);
    mount(parla, () => (
      <Show when={shown()}>
        <ParlaLoad namespaces={[late]}>
          <s>shown</s>
        </ParlaLoad>
      </Show>
    ));
    flush();
    setShown(false);
    flush();
    held.resolve(undefined);
    await vi.waitFor(() => {
      expect(parla.loaded([late])).toBeDefined();
    });
    await parla.switchLocale('it');
    expect(late.load.it).not.toHaveBeenCalled();
  });

  it('ParlaLoad holds back children that read no namespace', async () => {
    const parla = createParla({ catalog: { ...catalog } });
    mount(parla, () => (
      <ParlaLoad namespaces={[shop]} fallback={<u>gate</u>}>
        <s>static</s>
      </ParlaLoad>
    ));
    expect(text('u')).toBe('gate');
    await vi.waitFor(() => {
      expect(text('s')).toBe('static');
    });
    expect(parla.loaded([shop])).toBeDefined();
  });

  it('ParlaLoad hands a failed download to <Errored>', async () => {
    mount(createParla({ catalog, locale: 'it' }), () => (
      <ParlaLoad namespaces={[english]}>
        <b>ready</b>
      </ParlaLoad>
    ));
    await vi.waitFor(() => {
      expect(text('em')).toMatch(/english/);
    });
    expect(text('b')).toBeUndefined();
  });

  it('reads each namespace from what core loaded', async () => {
    const parla = createParla({ catalog });
    const loaded = await parla.load([shop, extra]);
    const seen: Array<unknown> = [];
    function Probe(): JSX.Element {
      const { t } = useParla([extra, shop]);
      return <b>{(seen.push(t.extra, t.shop), '')}</b>;
    }
    mount(parla, () => <Probe />);
    expect(seen[0]).toBe(loaded.extra);
    expect(seen[1]).toBe(loaded.shop);
  });

  it('shows one locale while Solid holds a switch back for data', async () => {
    const parla = createParla({ catalog });
    await parla.load([extra]);
    const data = Promise.withResolvers<string>();
    const [count, setCount] = createSignal(0);
    const [shown, setShown] = createSignal(false);
    function Posts(): JSX.Element {
      const { locale } = useLocale();
      const posts = createMemo(async () => (locale() === 'it' ? data.promise : 'posts'));
      return <i>{posts()}</i>;
    }
    function Probe(): JSX.Element {
      const { t } = useParla([extra]);
      const { locale } = useLocale();
      return <b>{`${count()} ${t.extra.hello()} ${locale()}`}</b>;
    }
    mount(parla, () => [
      <Loading>
        <Posts />
      </Loading>,
      <Probe />,
      <Show when={shown()}>
        <Probe />
      </Show>,
    ]);
    await vi.waitFor(() => {
      expect(root().textContent).toBe('posts0 Hello en');
    });
    await parla.switchLocale('it');
    flush();
    setCount(1);
    await nextTask();
    setShown(true);
    await nextTask();
    expect(parla.locale).toBe('it');
    expect(root().textContent).toMatch(/^posts1 Hello en(?:1 Hello en)?$/);
    data.resolve('articoli');
    await vi.waitFor(() => {
      expect(root().textContent).toBe('articoli1 Ciao it1 Ciao it');
    });
  });

  it('hands a failed download to <Errored>, and loads again at once on reset', async () => {
    let online = false;
    const en: Loader = async () => (online ? extra.load.en() : offline());
    const flaky: typeof extra = { name: 'extra', load: { en, it: en } };
    const parla = createParla({ catalog });
    function Flaky(): JSX.Element {
      const { t } = useParla([flaky]);
      return <span>{t.extra.hello()}</span>;
    }
    roots.push(
      render(
        () => (
          <ParlaProvider parla={parla}>
            <Errored
              fallback={(error, reset) => (
                <button type="button" onClick={reset}>
                  {(error() as Error).message}
                </button>
              )}>
              <Loading fallback={<i>loading</i>}>
                <Flaky />
              </Loading>
            </Errored>
          </ParlaProvider>
        ),
        root(),
      ),
    );
    await vi.waitFor(() => {
      expect(text('button')).toBe('offline');
    });
    online = true;
    root().querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(text('span')).toBe('Hello');
    });
  });

  it('hands a namespace built for other locales to <Errored>', () => {
    mount(createParla({ catalog }), () => <English />);
    expect(text('em')).toMatch(/namespace "english" was built for en, not it/);
  });

  it('follows another instance, and unsubscribes from the one it leaves', async () => {
    const [first, second] = [createParla({ catalog }), createParla({ catalog, locale: 'it' })];
    await first.load([extra]);
    await second.load([extra]);
    const left = vi.fn<() => void>();
    // A spy, not a copy: core warns of an instance it did not make.
    const { subscribe } = first;
    vi.spyOn(first, 'subscribe').mockImplementation((listener) => {
      const unsubscribe = subscribe(listener);
      return (): void => {
        left();
        unsubscribe();
      };
    });
    const [instance, setInstance] = createSignal(first);
    const [shown, setShown] = createSignal(true);
    function Probe(): JSX.Element {
      const { t } = useParla([extra]);
      return <b>{t.extra.hello()}</b>;
    }
    roots.push(
      render(
        () => (
          <Show when={shown()}>
            <ParlaProvider parla={instance()}>
              <Probe />
            </ParlaProvider>
          </Show>
        ),
        root(),
      ),
    );
    flush();
    expect(text('b')).toBe('Hello');
    expect(left).not.toHaveBeenCalled();
    setInstance(second);
    flush();
    expect(text('b')).toBe('Ciao');
    expect(left).toHaveBeenCalledTimes(1);
    setInstance(first);
    flush();
    expect(text('b')).toBe('Hello');
    setShown(false);
    flush();
    expect(left).toHaveBeenCalledTimes(2);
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
    mount(parla, () => <Status />);
    expect(text('s')).toBe('undefined');
    const switching = parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(text('s')).toBe('pending');
    });
    gate.resolve(undefined);
    await expect(switching).rejects.toThrow('offline');
    flush();
    expect(text('s')).toBe('offline');
  });

  it('explains a missing provider', () => {
    roots.push(
      render(
        () => (
          <Errored fallback={(error) => <em>{(error() as Error).message}</em>}>
            <Shop />
          </Errored>
        ),
        root(),
      ),
    );
    flush();
    expect(text('em')).toMatch(/ParlaProvider/);
  });
});
