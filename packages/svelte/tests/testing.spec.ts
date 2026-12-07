import { render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createParla } from '../src/index.ts';

import Cart from './testing/Cart.svelte';
import Dialog from './testing/Dialog.svelte';
import { catalog, checkout } from './testing/namespaces.ts';
import WithParla from './testing/WithParla.svelte';

const heading = (): string | null => screen.getByRole('heading').textContent;

// The examples of site/src/content/docs/adapters/svelte-testing.mdx
describe('the testing page', () => {
  // `svelteTesting()` cleans up after each test.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders with every namespace loaded', () => {
    const warn = vi.spyOn(console, 'warn');
    render(WithParla, { props: { component: Cart, props: { count: 2 } } });
    expect(heading()).toBe('2 items');
    expect(warn).not.toHaveBeenCalled();
  });

  it('switches locale on an instance of its own, loaded first', async () => {
    const own = createParla({ catalog });
    await own.load([checkout]);
    render(WithParla, { props: { parla: own, component: Cart, props: { count: 2 } } });
    await own.switchLocale('it');
    expect(heading()).toBe('2 articoli');
  });

  it('renders pending until a catalog of its own loads', async () => {
    const own = createParla({ catalog: { ...catalog } });
    render(WithParla, { props: { parla: own, component: Dialog, props: {} } });
    expect(screen.getByText('loading')).toBeDefined();
    await expect(screen.findByRole('heading')).resolves.toHaveProperty('textContent', '2 items');
  });

  it('hands a download made to fail to the boundary', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    vi.spyOn(checkout.load, 'en').mockRejectedValue(new Error('offline'));
    const own = createParla({ catalog });
    render(WithParla, { props: { parla: own, component: Dialog, props: {} } });
    await expect(screen.findByRole('alert')).resolves.toHaveProperty('textContent', 'offline');
  });

  it('throws, naming what to load, for a namespace the instance did not load', () => {
    const own = createParla({ catalog });
    expect(() =>
      render(WithParla, { props: { parla: own, component: Cart, props: { count: 2 } } }),
    ).toThrow(
      '[parla] "checkout" is not loaded for "en": load it in the route\'s loader, or in a <ParlaLoad> above this component',
    );
  });
});
