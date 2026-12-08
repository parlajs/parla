import { act, cleanup, render, screen } from '@testing-library/react';
import { Component, Suspense } from 'react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createParla, ParlaProvider, useParla } from '../src/index.ts';

import { catalog } from './app/src/parla/catalog.js';
import { checkout } from './app/src/parla/namespaces/checkout.js';
import { withParla } from './app/test/parla.tsx';

function Cart({ count }: { count: number }): ReactNode {
  const { t } = useParla([checkout]);
  return <h1>{t.checkout.cart.items({ count })}</h1>;
}

function Section({ children }: { children: ReactNode }): ReactNode {
  return <section>{children}</section>;
}

class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  override state: { error?: Error } = {};

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override render(): ReactNode {
    return this.state.error ? <p role="alert">{this.state.error.message}</p> : this.props.children;
  }
}

const heading = (): string | null => screen.getByRole('heading').textContent;

// The examples of site/src/content/docs/adapters/react/testing.mdx
describe('the testing page', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders with every namespace loaded, around a wrapper of its own', () => {
    const error = vi.spyOn(console, 'error');
    // region: wrapper
    render(<Cart count={2} />, { wrapper: withParla(Section) });
    // endregion: wrapper
    expect(heading()).toBe('2 items');
    expect(document.querySelector('section > h1')).not.toBeNull();
    expect(error).not.toHaveBeenCalled();
  });

  it('shows no fallback for an instance of a catalog already downloaded', () => {
    const own = createParla({ catalog });
    render(
      <ParlaProvider parla={own}>
        <Suspense fallback={<p>loading</p>}>
          <Cart count={2} />
        </Suspense>
      </ParlaProvider>,
    );
    expect(heading()).toBe('2 items');
  });

  it('switches locale on an instance of its own', async () => {
    const error = vi.spyOn(console, 'error');
    // region: own
    const own = createParla({ catalog });
    render(
      <ParlaProvider parla={own}>
        <Cart count={2} />
      </ParlaProvider>,
    );
    await act(async () => {
      await own.switchLocale('it');
    });
    // endregion: own
    expect(heading()).toBe('2 articoli');
    expect(error).not.toHaveBeenCalled();
  });

  it('loads a catalog of its own in an awaited act', async () => {
    const error = vi.spyOn(console, 'error');
    const own = createParla({ catalog: { ...catalog } });
    await act(async () => {
      render(
        <ParlaProvider parla={own}>
          <Suspense fallback={<p>loading</p>}>
            <Cart count={2} />
          </Suspense>
        </ParlaProvider>,
      );
      await own.load([checkout]);
    });
    expect(heading()).toBe('2 items');
    expect(error).not.toHaveBeenCalled();
  });

  it('hands a download made to fail to the error boundary', async () => {
    const onCaughtError = vi.fn<(error: unknown) => void>();
    vi.spyOn(checkout.load, 'en').mockRejectedValue(new Error('offline'));
    const own = createParla({ catalog });
    await act(async () => {
      render(
        <ParlaProvider parla={own}>
          <Boundary>
            <Suspense fallback={<p>loading</p>}>
              <Cart count={2} />
            </Suspense>
          </Boundary>
        </ParlaProvider>,
        { onCaughtError },
      );
      await expect(own.load([checkout])).rejects.toThrow('offline');
    });
    expect(screen.getByRole('alert').textContent).toBe('offline');
    expect(onCaughtError.mock.calls.map(([error]) => String(error))).toStrictEqual([
      'Error: offline',
    ]);
  });

  it('shows the fallback of a synchronous render, then the namespace an awaited act loads', async () => {
    // region: suspending
    const own = createParla({ catalog: { ...catalog } });
    render(
      <ParlaProvider parla={own}>
        <Suspense fallback={<p>loading</p>}>
          <Cart count={2} />
        </Suspense>
      </ParlaProvider>,
    );
    expect(screen.getByText('loading')).toBeDefined();
    await act(async () => {
      await own.load([checkout]);
    });
    // endregion: suspending
    expect(heading()).toBe('2 items');
  });
});
