import { describe, expect, it, vi } from 'vitest';

import { createParla } from '../src/index.ts';
import type { Catalog, Namespace } from '../src/index.ts';
import type { Loader } from '../src/namespace.ts';

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

const title =
  (text: string): Loader =>
  async () =>
    Promise.resolve({ default: () => ({ title: (): string => text }) });

// As `parla build` types it.
const checkout: Namespace<
  'checkout',
  { readonly node: string; readonly messages: { readonly title: () => string } },
  'en' | 'it'
> = { name: 'checkout', load: { en: title('Checkout'), it: title('Cassa') } };

describe('a page without a framework', () => {
  it('reads t again once a switch lands', async () => {
    vi.stubGlobal('document', { title: '' });
    const parla = createParla({ catalog });
    // region: plain
    const shown = [checkout] as const;
    const render = (): void => {
      const t = parla.loaded(shown); // the current locale's
      if (t) {
        document.title = t.checkout.title();
      }
    };
    parla.subscribe(render);
    await parla.load(shown);
    render();
    expect(document.title).toBe('Checkout');
    await parla.switchLocale('it'); // renders "Cassa"
    expect(document.title).toBe('Cassa');
    // endregion: plain
    vi.unstubAllGlobals();
  });

  it('keeps the locale a t loaded in', async () => {
    const parla = createParla({ catalog });
    const t = await parla.load([checkout]);
    await parla.switchLocale('it');
    expect(t.checkout.title()).toBe('Checkout');
    expect(parla.loaded([checkout])?.checkout.title()).toBe('Cassa');
  });
});
