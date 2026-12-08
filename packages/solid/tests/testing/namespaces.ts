import type { Catalog, Namespace, NamespaceKind } from '../../src/index.ts';

type Loader = Namespace['load'][string];

// What `parla build` would generate for the testing page's `checkout`.
export const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

interface CheckoutKind extends NamespaceKind {
  readonly messages: { cart: { items: (params: { count: number }) => string } };
}

const checkoutIn =
  (items: string): Loader =>
  async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    return {
      default: () => ({
        cart: { items: ({ count }: { count: number }): string => `${count} ${items}` },
      }),
    };
  };

export const checkout: Namespace<'checkout', CheckoutKind, 'en' | 'it'> = {
  name: 'checkout',
  load: { en: checkoutIn('items'), it: checkoutIn('articoli') },
};
