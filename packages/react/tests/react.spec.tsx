import type { Catalog, Namespace, NamespaceKind } from '@parlajs/core';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { Component, startTransition, StrictMode, Suspense, useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { Mock } from 'vitest';

import { createParla, ParlaLoad, ParlaProvider, useLocale, useParla } from '../src/index.ts';
import type { Parla, Translations } from '../src/index.ts';

type Loader = Namespace['load'][string];

// What `parla build` would generate for these namespaces.
interface ShopMessages<Node> {
  title: () => string;
  terms: (params: { link: (children: Node) => Node }) => Node;
}
interface ShopKind extends NamespaceKind {
  readonly messages: ShopMessages<this['node']>;
}
interface ExtraKind extends NamespaceKind {
  readonly messages: { hello: () => string };
}
interface BrokenKind extends NamespaceKind {
  readonly messages: { never: () => string };
}

// Resolves after React yields, as `import()` does; a quicker one hides React's replay of a suspended render.
async function nextTask(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 10);
  });
}

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

const shop: Namespace<'shop', ShopKind, 'en' | 'it'> = {
  name: 'shop',
  load: {
    en: async () => {
      await nextTask();
      return {
        default: ($) => ({
          title: () => 'Shop',
          terms: (p: Record<string, unknown>) => $.rich(['Read the ', $.tag(p, 'link', ['terms'])]),
        }),
      };
    },
    it: async () => {
      await nextTask();
      return {
        default: ($) => ({
          title: () => 'Negozio',
          terms: (p: Record<string, unknown>) =>
            $.rich(['Leggi i ', $.tag(p, 'link', ['termini'])]),
        }),
      };
    },
  },
};

const extra: Namespace<'extra', ExtraKind, 'en' | 'it'> = {
  name: 'extra',
  load: {
    en: async () => {
      await nextTask();
      return { default: () => ({ hello: () => 'Hello' }) };
    },
    it: async () => {
      await nextTask();
      return { default: () => ({ hello: () => 'Ciao' }) };
    },
  },
};

const offline: Loader = async () => {
  await nextTask();
  throw new Error('offline');
};
const broken: Namespace<'broken', BrokenKind, 'en' | 'it'> = {
  name: 'broken',
  load: { en: offline, it: offline },
};
// Built for English only, in an app that also speaks Italian.
const english = { name: 'english', load: { en: offline } } as Namespace<'english', BrokenKind>;

const link = (children: ReactNode): ReactNode => <a href="/terms">{children}</a>;

function Shop(): ReactNode {
  const { t } = useParla([shop]);
  const { locale, locales, switchLocale } = useLocale();
  return (
    <div>
      <h1>{t.shop.title()}</h1>
      <p>{t.shop.terms({ link })}</p>
      <button
        type="button"
        onClick={() => {
          void switchLocale(locales.find((l) => l !== locale) ?? locale);
        }}>
        {locale}
      </button>
    </div>
  );
}

// A child demands the namespaces it reads; a parent's wider `t` satisfies it.
function Hello({ t }: { t: Translations<typeof extra> }): ReactNode {
  return <span>{t.extra.hello()}</span>;
}

function Greeting(): ReactNode {
  const { t } = useParla([shop, extra]);
  return (
    <h1>
      <Hello t={t} /> {t.shop.title()}
    </h1>
  );
}

function Offline(): ReactNode {
  useParla([broken]);
  return <span>ready</span>;
}

function English(): ReactNode {
  useParla([english]);
  return <span>ready</span>;
}

function Reads({ list }: { list: ReadonlyArray<Namespace> }): ReactNode {
  useParla(list);
  return <b>ready</b>;
}

function Status(): ReactNode {
  const { pending, error } = useLocale();
  return <span>{pending ? 'pending' : String((error as Error | undefined)?.message)}</span>;
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | undefined }> {
  override state: { error: Error | undefined } = { error: undefined };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }
    // Resets, as a retry button does.
    return (
      <button
        type="button"
        onClick={() => {
          this.setState({ error: undefined });
        }}>
        {error.message}
      </button>
    );
  }
}

// What the boundaries caught: React logs a caught error unless the root handles it.
function messagesOf(onCaughtError: Mock<(error: unknown) => void>): Array<string> {
  return onCaughtError.mock.calls.map(([error]) => (error as Error).message);
}

// Starts a transition in a layout effect, as routers do.
function ExtraRoute(): ReactNode {
  const { t } = useParla([extra]);
  const [page, setPage] = useState('pending');
  useLayoutEffect(() => {
    startTransition(() => {
      setPage('ready');
    });
  }, []);
  return (
    <h1>
      {t.extra.hello()} {page}
    </h1>
  );
}

// Past React's 5 ms slice, so the boundaries around it render in separate tasks.
function Busy(): ReactNode {
  const end = performance.now() + 30;
  while (performance.now() < end) {
    // waits
  }
  return null;
}

// Outside `act`, as in the browser: its retries of a suspended tree differ.
function rootOutsideAct(options: { onCaughtError?: (error: unknown) => void } = {}): {
  container: HTMLElement;
  root: Root;
} {
  const global = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  global.IS_REACT_ACT_ENVIRONMENT = false;
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container, options);
  onTestFinished(() => {
    root.unmount();
    container.remove();
    global.IS_REACT_ACT_ENVIRONMENT = true;
  });
  return { container, root };
}

// Every text the container shows from now on.
function textsOf(container: HTMLElement): Array<string> {
  const seen: Array<string> = [];
  const observer = new MutationObserver(() => {
    seen.push(container.textContent);
  });
  observer.observe(container, { childList: true, subtree: true, characterData: true });
  onTestFinished(() => {
    observer.disconnect();
  });
  return seen;
}

function wrapperFor(parla: Parla): (props: { children: ReactNode }) => ReactNode {
  return function Wrapper({ children }) {
    return <ParlaProvider parla={parla}>{children}</ParlaProvider>;
  };
}

describe('@parlajs/react', () => {
  // RTL cleans up on its own only with vitest globals.
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('warns when handed an instance another copy of core made', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    render(<ParlaProvider parla={createParla({ catalog })} />);
    expect(warn).not.toHaveBeenCalled();
    const other = createParla({ catalog });
    // Without the symbol only this copy's instances have.
    render(<ParlaProvider parla={Object.fromEntries(Object.entries(other)) as typeof other} />);
    expect(warn.mock.calls).toStrictEqual([
      ['[parla] this instance comes from another copy of @parlajs/core: dedupe it'],
    ]);
  });

  it('suspends until the namespace loads, renders rich text and switches locale without suspending', async () => {
    const consoleError = vi.spyOn(console, 'error');
    const parla = createParla({ catalog });
    await act(async () => {
      render(
        <ParlaProvider parla={parla}>
          <Suspense fallback={<span>loading</span>}>
            <Shop />
          </Suspense>
        </ParlaProvider>,
      );
      await parla.load([shop]);
    });
    expect(screen.getByRole('heading').textContent).toBe('Shop');
    expect(screen.getByRole('link').textContent).toBe('terms');
    expect(screen.getByRole('link').getAttribute('href')).toBe('/terms');

    await act(async () => {
      screen.getByRole('button').click();
      await vi.waitFor(() => {
        expect(parla.locale).toBe('it');
      });
    });
    expect(screen.getByRole('heading').textContent).toBe('Negozio');
    expect(screen.queryByText('loading')).toBeNull();
    expect(screen.getByRole('link').textContent).toBe('termini');
    expect(screen.getByRole('button').textContent).toBe('it');
    // React reports a misused `use()` through console.error, not by throwing.
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('suspends and resumes outside act and in StrictMode, as in the browser, without misusing use()', async () => {
    const consoleError = vi.spyOn(console, 'error');
    const global = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    global.IS_REACT_ACT_ENVIRONMENT = false;
    // RTL's `render` always wraps in `act`, which retries a suspended tree differently.
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    try {
      root.render(
        <StrictMode>
          <ParlaProvider parla={createParla({ catalog })}>
            <Suspense fallback={<span>loading</span>}>
              <Shop />
            </Suspense>
          </ParlaProvider>
        </StrictMode>,
      );
      await vi.waitFor(() => {
        expect(screen.getByRole('heading').textContent).toBe('Shop');
      });
    } finally {
      root.unmount();
      global.IS_REACT_ACT_ENVIRONMENT = true;
    }
    // React reports a misused `use()` through console.error, not by throwing.
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('loads several namespaces at once, keyed by namespace, with a `t` that keeps its identity', async () => {
    const parla = createParla({ catalog });
    const hook = await act(async () => {
      const rendered = renderHook(() => useParla([shop, extra]), {
        wrapper: wrapperFor(parla),
      });
      await parla.load([shop, extra]);
      return rendered;
    });
    const { result, rerender } = hook;
    const { t } = result.current;
    expect([t.shop.title(), t.extra.hello()]).toStrictEqual(['Shop', 'Hello']);
    rerender();
    expect(result.current.t).toBe(t);
  });

  it('never suspends for namespaces loaded ahead, and passes `t` down typed', async () => {
    const parla = createParla({ catalog });
    await parla.load([shop, extra]);
    act(() => {
      render(
        <ParlaProvider parla={parla}>
          <Suspense fallback={<span>loading</span>}>
            <Greeting />
          </Suspense>
        </ParlaProvider>,
      );
    });
    expect(screen.queryByText('loading')).toBeNull();
    expect(screen.getByRole('heading').textContent).toBe('Hello Shop');
  });

  it('renders on a server, in an instance per request, what an earlier request downloaded', async () => {
    await createParla({ catalog }).load([shop]);
    const html = renderToString(
      <ParlaProvider parla={createParla({ catalog })}>
        <Suspense fallback={<span>loading</span>}>
          <Shop />
        </Suspense>
      </ParlaProvider>,
    );
    expect(html).toContain('<h1>Shop</h1>');
  });

  it('lets a synchronous act finish the transitions a layout effect starts, as routers do', async () => {
    const consoleError = vi.spyOn(console, 'error');
    const parla = createParla({ catalog });
    await parla.load([shop]);
    function Route(): ReactNode {
      const { t } = useParla([shop]);
      const [page, setPage] = useState('pending');
      useLayoutEffect(() => {
        startTransition(() => {
          setPage('ready');
        });
      }, []);
      return (
        <h1>
          {t.shop.title()} {page}
        </h1>
      );
    }
    render(<Route />, { wrapper: wrapperFor(parla) });
    expect(screen.getByRole('heading').textContent).toBe('Shop ready');
    // Past the microtasks after which React warns of an `act` that was not awaited.
    await nextTask();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('lets a synchronous act finish while another tree waits for its namespaces', async () => {
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([shop]);
    function Route(): ReactNode {
      const { t } = useParla([shop]);
      const [page, setPage] = useState('pending');
      useLayoutEffect(() => {
        startTransition(() => {
          setPage('ready');
        });
      }, []);
      return (
        <h1>
          {t.shop.title()} {page}
        </h1>
      );
    }
    // Awaited: a synchronous one stops once something suspends.
    await act(async () => {
      render(<ParlaLoad namespaces={[extra]} fallback="loading" />, { wrapper: wrapperFor(parla) });
      await Promise.resolve();
    });
    expect(screen.queryByText('loading')).not.toBeNull();
    render(<Route />, { wrapper: wrapperFor(parla) });
    expect(screen.getByRole('heading').textContent).toBe('Shop ready');
    await act(async () => {
      await parla.load([extra]);
    });
  });

  it('lets a synchronous act finish reading a list a tree suspended on, then left', async () => {
    const parla = createParla({ catalog: { ...catalog } });
    const left = await act(async () => {
      const view = render(<ParlaLoad namespaces={[extra]} fallback="loading" />, {
        wrapper: wrapperFor(parla),
      });
      await Promise.resolve();
      return view;
    });
    left.unmount();
    await act(async () => {
      await parla.load([extra]);
    });
    render(<ExtraRoute />, { wrapper: wrapperFor(parla) });
    expect(screen.getByRole('heading').textContent).toBe('Hello ready');
  });

  it('suspends boundaries on one list without a warning, however long their siblings render', async () => {
    const parla = createParla({ catalog: { ...catalog } });
    const slow: Namespace<'extra', ExtraKind, 'en' | 'it'> = {
      name: 'extra',
      load: {
        en: async () => {
          await new Promise((resolve) => {
            setTimeout(resolve, 200);
          });
          return { default: () => ({ hello: () => 'Hello' }) };
        },
        it: extra.load.it,
      },
    };
    function SlowHello(): ReactNode {
      const { t } = useParla([slow]);
      return <b>{t.extra.hello()}</b>;
    }
    const global = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    global.IS_REACT_ACT_ENVIRONMENT = false;
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    try {
      root.render(
        <ParlaProvider parla={parla}>
          <Suspense fallback="a">
            <SlowHello />
          </Suspense>
          <Suspense fallback="b">
            <Busy />
            <Busy />
            <SlowHello />
          </Suspense>
        </ParlaProvider>,
      );
      await vi.waitFor(() => {
        expect(container.querySelectorAll('b')).toHaveLength(2);
      });
    } finally {
      root.unmount();
      container.remove();
      global.IS_REACT_ACT_ENVIRONMENT = true;
    }
  });

  it('hands a failure to every boundary reading it, however long their siblings render', async () => {
    const en = vi.fn<Loader>(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
      throw new Error('offline');
    });
    const failing: typeof broken = { name: 'broken', load: { en, it: en } };
    const parla = createParla({ catalog: { ...catalog } });
    const onCaughtError = vi.fn<(error: unknown) => void>();
    const global = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    global.IS_REACT_ACT_ENVIRONMENT = false;
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container, { onCaughtError });
    try {
      root.render(
        <ParlaProvider parla={parla}>
          <Boundary>
            <Suspense fallback="a">
              <Reads list={[failing]} />
            </Suspense>
          </Boundary>
          <Boundary>
            <Suspense fallback="b">
              <Busy />
              <Busy />
              <Reads list={[failing]} />
            </Suspense>
          </Boundary>
        </ParlaProvider>,
      );
      await vi.waitFor(() => {
        expect(container.querySelectorAll('button')).toHaveLength(2);
      });
      expect(messagesOf(onCaughtError)).toStrictEqual(['offline', 'offline']);
      expect(en).toHaveBeenCalledTimes(1);
    } finally {
      root.unmount();
      container.remove();
      global.IS_REACT_ACT_ENVIRONMENT = true;
    }
  });

  it('ParlaLoad shows its fallback until all its namespaces load, and never at a switch', async () => {
    // A catalog of its own: instances of one catalog share what they loaded.
    const consoleError = vi.spyOn(console, 'error');
    const parla = createParla({ catalog: { ...catalog } });
    const fallback = vi.fn<() => ReactNode>(() => 'loading');
    function Fallback(): ReactNode {
      return fallback();
    }
    const global = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    global.IS_REACT_ACT_ENVIRONMENT = false;
    // Outside `act`, which never retries a tree that suspended in a synchronous one.
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    try {
      root.render(
        <ParlaProvider parla={parla}>
          <ParlaLoad namespaces={[shop, extra]} fallback={<Fallback />}>
            <Greeting />
          </ParlaLoad>
        </ParlaProvider>,
      );
      await vi.waitFor(() => {
        expect(screen.getByRole('heading').textContent).toBe('Hello Shop');
      });
      expect(fallback).toHaveBeenCalledWith();
      fallback.mockClear();
      await parla.switchLocale('it');
      await vi.waitFor(() => {
        expect(screen.getByRole('heading').textContent).toBe('Ciao Negozio');
      });
      expect(fallback).not.toHaveBeenCalled();
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      root.unmount();
      container.remove();
      global.IS_REACT_ACT_ENVIRONMENT = true;
    }
  });

  it('ParlaLoad shows its children as soon as they load, not once React has held them for 300 ms', async () => {
    const { container, root } = rootOutsideAct();
    const seen = textsOf(container);
    const start = performance.now();
    root.render(
      <ParlaProvider parla={createParla({ catalog: { ...catalog } })}>
        <ParlaLoad namespaces={[shop, extra]} fallback="loading">
          <Greeting />
        </ParlaLoad>
      </ParlaProvider>,
    );
    await vi.waitFor(
      () => {
        expect(container.textContent).toBe('Hello Shop');
      },
      { interval: 5 },
    );
    expect(performance.now() - start).toBeLessThan(250);
    expect(seen).toStrictEqual(['loading', 'Hello Shop']);
  });

  it('ParlaLoad waits for the locale a switch picked while it loaded', async () => {
    const held = Promise.withResolvers<undefined>();
    const late: typeof extra = {
      name: 'extra',
      load: {
        en: async () => {
          await held.promise;
          return extra.load.en();
        },
        it: extra.load.it,
      },
    };
    function Late(): ReactNode {
      const { t } = useParla([late]);
      return t.extra.hello();
    }
    const { container, root } = rootOutsideAct();
    const seen = textsOf(container);
    const parla = createParla({ catalog: { ...catalog } });
    root.render(
      <ParlaProvider parla={parla}>
        <ParlaLoad namespaces={[late]} fallback="loading">
          <Late />
        </ParlaLoad>
      </ParlaProvider>,
    );
    await vi.waitFor(() => {
      expect(container.textContent).toBe('loading');
    });
    await parla.switchLocale('it');
    held.resolve(undefined);
    await vi.waitFor(() => {
      expect(container.textContent).toBe('Ciao');
    });
    expect(seen).toStrictEqual(['loading', 'Ciao']);
  });

  it('ParlaLoad keeps the state of its children when its list grows', async () => {
    const { container, root } = rootOutsideAct();
    const parla = createParla({ catalog: { ...catalog } });
    const mounted = vi.fn<() => void>();
    function Counted(): ReactNode {
      useState(mounted);
      return <b>shown</b>;
    }
    const show = (namespaces: ReadonlyArray<Namespace>): void => {
      root.render(
        <ParlaProvider parla={parla}>
          <ParlaLoad namespaces={namespaces} fallback="loading">
            <Counted />
          </ParlaLoad>
        </ParlaProvider>,
      );
    };
    show([shop]);
    await vi.waitFor(() => {
      expect(container.textContent).toBe('shown');
    });
    show([shop, extra]);
    await vi.waitFor(() => {
      expect(parla.loaded([shop, extra])).toBeDefined();
      expect(container.textContent).toBe('shown');
    });
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('ParlaLoad loads again as soon as the error boundary resets', async () => {
    let online = false;
    const flaky: typeof extra = {
      name: 'extra',
      load: { en: async () => (online ? extra.load.en() : offline()), it: extra.load.it },
    };
    const onCaughtError = vi.fn<(error: unknown) => void>();
    const { container, root } = rootOutsideAct({ onCaughtError });
    root.render(
      <ParlaProvider parla={createParla({ catalog: { ...catalog } })}>
        <Boundary>
          <ParlaLoad namespaces={[flaky]} fallback="loading">
            <b>shown</b>
          </ParlaLoad>
        </Boundary>
      </ParlaProvider>,
    );
    await vi.waitFor(() => {
      expect(container.textContent).toBe('offline');
    });
    online = true;
    container.querySelector('button')?.click();
    await vi.waitFor(() => {
      expect(container.textContent).toBe('shown');
    });
    expect(messagesOf(onCaughtError)).toStrictEqual(['offline']);
  });

  it('never shows the fallback for a switch between a commit and its effects', async () => {
    const parla = createParla({ catalog: { ...catalog } });
    // Loaded by a page that left: nothing keeps it for switches.
    await parla.load([shop]);
    parla.retain([shop])();
    const fallback = vi.fn<() => ReactNode>(() => 'loading');
    function Fallback(): ReactNode {
      return fallback();
    }
    const global = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    global.IS_REACT_ACT_ENVIRONMENT = false;
    const container = document.createElement('div');
    document.body.append(container);
    // Runs in the microtask after the commit, before React's passive effects.
    const observer = new MutationObserver(() => {
      if (container.querySelector('h1')?.textContent === 'Shop') {
        observer.disconnect();
        void parla.switchLocale('it');
      }
    });
    observer.observe(container, { childList: true, subtree: true });
    const root = createRoot(container);
    try {
      root.render(
        <ParlaProvider parla={parla}>
          <Suspense fallback={<Fallback />}>
            <Shop />
          </Suspense>
        </ParlaProvider>,
      );
      await vi.waitFor(() => {
        expect(container.querySelector('h1')?.textContent).toBe('Negozio');
      });
      expect(fallback).not.toHaveBeenCalled();
    } finally {
      observer.disconnect();
      root.unmount();
      container.remove();
      global.IS_REACT_ACT_ENVIRONMENT = true;
    }
  });

  it('ParlaLoad hands a failed download to the error boundary', async () => {
    const parla = createParla({ catalog });
    const onCaughtError = vi.fn<(error: unknown) => void>();
    await act(async () => {
      render(
        <ParlaProvider parla={parla}>
          <Boundary>
            <ParlaLoad namespaces={[broken]}>
              <span>ready</span>
            </ParlaLoad>
          </Boundary>
        </ParlaProvider>,
        { onCaughtError },
      );
      await expect(parla.load([broken])).rejects.toThrow('offline');
    });
    await expect(screen.findByText('offline')).resolves.toBeDefined();
    expect(messagesOf(onCaughtError)).toStrictEqual(['offline']);
  });

  it('hands a failed download to the error boundary', async () => {
    const parla = createParla({ catalog });
    const onCaughtError = vi.fn<(error: unknown) => void>();
    await act(async () => {
      render(
        <ParlaProvider parla={parla}>
          <Boundary>
            <Suspense fallback={<span>loading</span>}>
              <Offline />
            </Suspense>
          </Boundary>
        </ParlaProvider>,
        { onCaughtError },
      );
      await expect(parla.load([broken])).rejects.toThrow('offline');
    });
    await expect(screen.findByText('offline')).resolves.toBeDefined();
    expect(messagesOf(onCaughtError)).toStrictEqual(['offline']);
  });

  it('loads again when the error boundary resets', async () => {
    let online = false;
    const flaky: typeof extra = {
      name: 'extra',
      load: { en: async () => (online ? extra.load.en() : offline()), it: extra.load.it },
    };
    function Hi(): ReactNode {
      const { t } = useParla([flaky]);
      return <b>{t.extra.hello()}</b>;
    }
    const parla = createParla({ catalog: { ...catalog } });
    const onCaughtError = vi.fn<(error: unknown) => void>();
    await act(async () => {
      render(
        <ParlaProvider parla={parla}>
          <Boundary>
            <Suspense fallback="loading">
              <Hi />
            </Suspense>
          </Boundary>
        </ParlaProvider>,
        { onCaughtError },
      );
      await expect(parla.load([flaky])).rejects.toThrow('offline');
    });
    await expect(screen.findByText('offline')).resolves.toBeDefined();
    online = true;
    // A second after the error showed: renders until then are React's.
    vi.setSystemTime(Date.now() + 1500);
    onTestFinished(() => {
      vi.useRealTimers();
    });
    await act(async () => {
      screen.getByRole('button').click();
      await parla.load([flaky]);
    });
    expect(screen.getByText('Hello')).toBeDefined();
    expect(messagesOf(onCaughtError)).toStrictEqual(['offline']);
  });

  it('loads again when the error boundary resets more often than once a second', async () => {
    let online = false;
    const en = vi.fn<Loader>(async () => (online ? extra.load.en() : offline()));
    const flaky: typeof extra = { name: 'extra', load: { en, it: extra.load.it } };
    function Hi(): ReactNode {
      const { t } = useParla([flaky]);
      return <b>{t.extra.hello()}</b>;
    }
    const parla = createParla({ catalog: { ...catalog } });
    const onCaughtError = vi.fn<(error: unknown) => void>();
    await act(async () => {
      render(
        <ParlaProvider parla={parla}>
          <Boundary>
            <Suspense fallback="loading">
              <Hi />
            </Suspense>
          </Boundary>
        </ParlaProvider>,
        { onCaughtError },
      );
      await expect(parla.load([flaky])).rejects.toThrow('offline');
    });
    await expect(screen.findByText('offline')).resolves.toBeDefined();
    online = true;
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const downloads = en.mock.calls.length;
    let now = Date.now();
    // A reset each half second, each read within a second of the last.
    for (let reset = 0; reset < 20 && screen.queryByRole('button'); reset += 1) {
      now += 500;
      vi.setSystemTime(now);
      // oxlint-disable-next-line no-await-in-loop -- one reset after another
      await act(async () => {
        screen.getByRole('button').click();
        await nextTask();
        await nextTask();
      });
    }
    expect(screen.getByText('Hello')).toBeDefined();
    // Resets within the first seconds showed the error again, without a download.
    expect(messagesOf(onCaughtError).length).toBeGreaterThan(5);
    expect(en).toHaveBeenCalledTimes(downloads + 1);
  });

  it('throws a failure only for the list and locale that failed', async () => {
    const loaders = { en: vi.fn<Loader>(offline), it: vi.fn<Loader>(offline) };
    const failing: typeof broken = { name: 'broken', load: loaders };
    const parla = createParla({ catalog: { ...catalog } });
    const onCaughtError = vi.fn<(error: unknown) => void>();
    const show = async (list: ReadonlyArray<Namespace>): Promise<void> => {
      await act(async () => {
        render(
          <ParlaProvider parla={parla}>
            <Boundary>
              <Suspense fallback="loading">
                <Reads list={list} />
              </Suspense>
            </Boundary>
          </ParlaProvider>,
          { onCaughtError },
        );
        // Not `parla.load`: inside `act`, it would download before the render does.
        await nextTask();
        await nextTask();
      });
      await screen.findAllByRole('button');
      cleanup();
    };
    // Left before its download failed: no render read the failure.
    const left = await act(async () => {
      const view = render(<ParlaLoad namespaces={[failing]} />, { wrapper: wrapperFor(parla) });
      await Promise.resolve();
      return view;
    });
    left.unmount();
    await act(async () => {
      await expect(parla.load([failing])).rejects.toThrow('offline');
    });
    await show([failing, extra]);
    await act(async () => {
      await parla.switchLocale('it');
    });
    await show([failing]);
    expect([loaders.en.mock.calls.length, loaders.it.mock.calls.length]).toStrictEqual([2, 1]);
  });

  it('loads again a list whose failure came after its reader left', async () => {
    const answer = Promise.withResolvers<undefined>();
    let online = false;
    const en = vi.fn<Loader>(async () => {
      await answer.promise;
      return online ? extra.load.en() : offline();
    });
    const flaky: typeof extra = { name: 'extra', load: { en, it: extra.load.it } };
    const parla = createParla({ catalog: { ...catalog } });
    const left = render(<ParlaLoad namespaces={[flaky]} />, { wrapper: wrapperFor(parla) });
    left.unmount();
    await act(async () => {
      answer.resolve(undefined);
      await nextTask();
      await nextTask();
    });
    online = true;
    // Long past React's retry of a render, which never came.
    vi.setSystemTime(Date.now() + 5000);
    onTestFinished(() => {
      vi.useRealTimers();
    });
    render(
      <Boundary>
        <Suspense fallback="loading">
          <Reads list={[flaky]} />
        </Suspense>
      </Boundary>,
      { wrapper: wrapperFor(parla) },
    );
    await act(async () => {
      await vi.waitFor(() => {
        expect(parla.loaded([flaky])).toBeDefined();
      });
    });
    expect(screen.getByText('ready')).toBeDefined();
    expect(en).toHaveBeenCalledTimes(2);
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
    const view = await act(async () => {
      const rendered = render(
        <ParlaLoad namespaces={[late]}>
          <span>shown</span>
        </ParlaLoad>,
        { wrapper: wrapperFor(parla) },
      );
      await Promise.resolve();
      return rendered;
    });
    view.unmount();
    await act(async () => {
      held.resolve(undefined);
      await vi.waitFor(() => {
        expect(parla.loaded([late])).toBeDefined();
      });
      await parla.switchLocale('it');
    });
    expect(late.load.it).not.toHaveBeenCalled();
  });

  it('has a switch load what is on screen, not what was', async () => {
    const gone: typeof extra = {
      name: 'extra',
      load: { en: extra.load.en, it: vi.fn<Loader>(extra.load.it) },
    };
    const parla = createParla({ catalog: { ...catalog } });
    const view = await act(async () => {
      const rendered = render(
        <ParlaLoad namespaces={[gone]}>
          <span>shown</span>
        </ParlaLoad>,
        { wrapper: wrapperFor(parla) },
      );
      await parla.load([gone]);
      return rendered;
    });
    expect(screen.getByText('shown')).toBeDefined();
    view.unmount();
    await act(async () => {
      await parla.switchLocale('it');
    });
    expect(gone.load.it).not.toHaveBeenCalled();
  });

  it('hands a namespace built for other locales to the error boundary', () => {
    const onCaughtError = vi.fn<(error: unknown) => void>();
    act(() => {
      render(
        <ParlaProvider parla={createParla({ catalog })}>
          <Boundary>
            <English />
          </Boundary>
        </ParlaProvider>,
        { onCaughtError },
      );
    });
    expect(screen.getByText(/namespace "english" was built for en, not it/)).toBeDefined();
    expect(messagesOf(onCaughtError)).toStrictEqual([
      '[parla] namespace "english" was built for en, not it',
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
    act(() => {
      render(<Status />, { wrapper: wrapperFor(parla) });
    });
    expect(screen.getByText('undefined')).toBeDefined();
    let switching: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      switching = parla.switchLocale('it');
      await Promise.resolve();
    });
    expect(screen.getByText('pending')).toBeDefined();
    await act(async () => {
      gate.resolve(undefined);
      await expect(switching).rejects.toThrow('offline');
    });
    expect(screen.getByText('offline')).toBeDefined();
  });

  it('explains a missing provider', () => {
    expect(() => render(<Offline />)).toThrow(/ParlaProvider/);
  });
});

describe('params holding HTML', () => {
  it('render as text, also inside markup: React escapes them', async () => {
    interface GreetKind extends NamespaceKind {
      readonly messages: {
        hi: (params: { name: string; b: (children: ReactNode) => ReactNode }) => ReactNode;
      };
    }
    const greet: Namespace<'greet', GreetKind, 'en' | 'it'> = {
      name: 'greet',
      load: {
        en: async () =>
          Promise.resolve({
            default: ($) => ({
              hi: (p: Record<string, unknown>) =>
                $.rich(['Hi ', $.tag(p, 'b', [$.str(p['name'])]), ', ', $.str(p['name'])]),
            }),
          }),
        it: offline,
      },
    };
    const payload = '<img src=x onerror="alert(1)">';
    const t = await createParla({ catalog }).load([greet]);
    const { container } = render(<p>{t.greet.hi({ name: payload, b: (c) => <b>{c}</b> })}</p>);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')?.textContent).toBe(payload);
    expect(container.textContent).toBe(`Hi ${payload}, ${payload}`);
  });
});
