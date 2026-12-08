import { cleanup, render, renderHook, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { Errored, Loading } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createParla, ParlaProvider, useParla } from '../src/index.ts';

import { catalog } from './app/src/parla/catalog.js';
import { checkout } from './app/src/parla/namespaces/checkout.js';
import { withParla } from './app/test/parla.tsx';

function Cart(props: { count: number }): JSX.Element {
  const { t } = useParla([checkout]);
  return <h1>{t.checkout.cart.items({ count: props.count })}</h1>;
}

function Section(props: { children: JSX.Element }): JSX.Element {
  return <section>{props.children}</section>;
}

const heading = (): string | null => screen.getByRole('heading').textContent;

// The examples of site/src/content/docs/adapters/solid/testing.mdx
describe('the testing page', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders a component and a hook with every namespace loaded', () => {
    const warn = vi.spyOn(console, 'warn');
    // region: wrapper
    render(() => <Cart count={2} />, { wrapper: withParla(Section) });
    expect(heading()).toBe('2 items');
    expect(document.querySelector('section > h1')).not.toBeNull();
    const { result } = renderHook(() => useParla([checkout]), { wrapper: withParla() });
    // endregion: wrapper
    expect(result.t.checkout.cart.items({ count: 1 })).toBe('1 items');
    expect(warn).not.toHaveBeenCalled();
  });

  it('switches locale on an instance of its own', async () => {
    const warn = vi.spyOn(console, 'warn');
    // region: own
    const own = createParla({ catalog });
    render(() => (
      <ParlaProvider parla={own}>
        <Cart count={2} />
      </ParlaProvider>
    ));
    await own.switchLocale('it');
    // endregion: own
    expect(heading()).toBe('2 articoli');
    expect(warn).not.toHaveBeenCalled();
  });

  it('shows <Loading> until a catalog of its own loads', async () => {
    const warn = vi.spyOn(console, 'warn');
    const own = createParla({ catalog: { ...catalog } });
    render(() => (
      <ParlaProvider parla={own}>
        <Loading fallback={<p>loading</p>}>
          <Cart count={2} />
        </Loading>
      </ParlaProvider>
    ));
    expect(screen.getByText('loading')).toBeDefined();
    await expect(screen.findByRole('heading')).resolves.toHaveProperty('textContent', '2 items');
    expect(warn).not.toHaveBeenCalled();
  });

  it('hands a download made to fail to <Errored>', async () => {
    vi.spyOn(checkout.load, 'en').mockRejectedValue(new Error('offline'));
    const own = createParla({ catalog });
    render(() => (
      <ParlaProvider parla={own}>
        <Errored fallback={(error) => <p role="alert">{(error() as Error).message}</p>}>
          <Loading>
            <Cart count={2} />
          </Loading>
        </Errored>
      </ParlaProvider>
    ));
    await expect(screen.findByRole('alert')).resolves.toHaveProperty('textContent', 'offline');
  });

  it('warns of a namespace read outside <Loading> before it loads', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const own = createParla({ catalog: { ...catalog } });
    render(() => (
      <ParlaProvider parla={own}>
        <Cart count={2} />
      </ParlaProvider>
    ));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/^\[ASYNC_OUTSIDE_LOADING_BOUNDARY\]/);
    await expect(screen.findByRole('heading')).resolves.toHaveProperty('textContent', '2 items');
  });
});
