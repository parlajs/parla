import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, Suspense } from 'vue';

import { createParla, ParlaLoad, useParla } from '../src/index.ts';

import { catalog } from './app/src/parla/catalog.js';
import { checkout } from './app/src/parla/namespaces/checkout.js';
import { parla } from './app/test/parla.ts';

// A template, as an SFC's.
const Cart = defineComponent({
  props: { count: { type: Number, required: true } },
  setup: () => useParla([checkout]),
  template: '<h1>{{ t.checkout.cart.items({ count }) }}</h1>',
});

const Dialog = defineComponent({
  components: { Cart, ParlaLoad },
  setup: () => ({ checkout }),
  template: `<ParlaLoad :namespaces="[checkout]">
    <Cart :count="2" />
    <template #fallback><p>loading</p></template>
  </ParlaLoad>`,
});

enableAutoUnmount(afterEach);

// The examples of site/src/content/docs/adapters/vue/testing.mdx
describe('the testing page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders with every namespace loaded', () => {
    const warn = vi.spyOn(console, 'warn');
    // region: plugin
    const wrapper = mount(Cart, { props: { count: 2 }, global: { plugins: [parla] } });
    // endregion: plugin
    expect(wrapper.get('h1').text()).toBe('2 items');
    expect(warn).not.toHaveBeenCalled();
  });

  it('switches locale on an instance of its own, loaded first', async () => {
    // region: own
    const own = createParla({ catalog });
    await own.load([checkout]);
    const wrapper = mount(Cart, { props: { count: 2 }, global: { plugins: [own] } });
    await own.switchLocale('it');
    // endregion: own
    expect(wrapper.get('h1').text()).toBe('2 articoli');
  });

  it('shows no fallback for an instance of a catalog already downloaded', () => {
    const wrapper = mount(Dialog, { global: { plugins: [createParla({ catalog })] } });
    expect(wrapper.get('h1').text()).toBe('2 items');
  });

  it('shows the fallback until a catalog of its own loads', async () => {
    const own = createParla({ catalog: { ...catalog } });
    const wrapper = mount(Dialog, { global: { plugins: [own] } });
    expect(wrapper.text()).toBe('loading');
    await vi.waitFor(() => {
      expect(wrapper.find('h1').text()).toBe('2 items');
    });
  });

  it('hands a download made to fail to the error handler', async () => {
    vi.spyOn(checkout.load, 'en').mockRejectedValue(new Error('offline'));
    const errorHandler = vi.fn<() => void>();
    mount(Dialog, { global: { plugins: [createParla({ catalog })], config: { errorHandler } } });
    await vi.waitFor(() => {
      expect(errorHandler).toHaveBeenCalledWith(
        new Error('offline'),
        expect.anything(),
        expect.anything(),
      );
    });
  });

  it('throws, naming what to load, for a namespace the instance did not load', () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    expect(() =>
      mount(Cart, { props: { count: 2 }, global: { plugins: [createParla({ catalog })] } }),
    ).toThrow(
      '[parla] "checkout" is not loaded for "en": load it in the route\'s loader, or in a <ParlaLoad> above this component',
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(
      /^\[Vue warn\]: Property "t" was accessed during render/,
    );
  });

  it('logs a notice for <Suspense>, which async setups need', () => {
    const info = vi.spyOn(console, 'info').mockReturnValue();
    const own = createParla({ catalog });
    mount(() => h(Suspense), { global: { plugins: [own] } });
    expect(info.mock.calls).toStrictEqual([
      ['<Suspense> is an experimental feature and its API will likely change.'],
    ]);
  });
});
