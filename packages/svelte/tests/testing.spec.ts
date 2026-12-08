import { render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createParla, ParlaProvider } from '../src/index.ts';

import { catalog } from './app/src/parla/catalog.js';
import { checkout } from './app/src/parla/namespaces/checkout.js';
import { parla } from './app/test/parla.ts';
import Cart from './testing/Cart.svelte';
import Dialog from './testing/Dialog.svelte';

const heading = (): string | null => screen.getByRole('heading').textContent;

// The examples of site/src/content/docs/adapters/svelte/testing.mdx
describe('the testing page', () => {
  // `svelteTesting()` cleans up after each test.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders with every namespace loaded', () => {
    const warn = vi.spyOn(console, 'warn');
    // region: wrapper
    render(Cart, { count: 2 }, { wrapper: ParlaProvider, wrapperProps: { parla } });
    // endregion: wrapper
    expect(heading()).toBe('2 items');
    expect(warn).not.toHaveBeenCalled();
  });

  it('switches locale on an instance of its own, loaded first', async () => {
    // region: own
    const own = createParla({ catalog });
    await own.load([checkout]);
    render(Cart, { count: 2 }, { wrapper: ParlaProvider, wrapperProps: { parla: own } });
    await own.switchLocale('it');
    // endregion: own
    expect(heading()).toBe('2 articoli');
  });

  it('renders no pending for an instance of a catalog already downloaded', () => {
    const own = createParla({ catalog });
    render(Dialog, {}, { wrapper: ParlaProvider, wrapperProps: { parla: own } });
    expect(heading()).toBe('2 items');
  });

  it('renders pending until a catalog of its own loads', async () => {
    const own = createParla({ catalog: { ...catalog } });
    render(Dialog, {}, { wrapper: ParlaProvider, wrapperProps: { parla: own } });
    expect(screen.getByText('loading')).toBeDefined();
    await expect(screen.findByRole('heading')).resolves.toHaveProperty('textContent', '2 items');
  });

  it('hands a download made to fail to the boundary', async () => {
    vi.spyOn(checkout.load, 'en').mockRejectedValue(new Error('offline'));
    const own = createParla({ catalog });
    render(Dialog, {}, { wrapper: ParlaProvider, wrapperProps: { parla: own } });
    await expect(screen.findByRole('alert')).resolves.toHaveProperty('textContent', 'offline');
  });

  it('throws, naming what to load, for a namespace the instance did not load', () => {
    const own = createParla({ catalog });
    expect(() =>
      render(Cart, { count: 2 }, { wrapper: ParlaProvider, wrapperProps: { parla: own } }),
    ).toThrow(
      '[parla] "checkout" is not loaded for "en": load it in the route\'s loader, or in a <ParlaLoad> above this component',
    );
  });
});
