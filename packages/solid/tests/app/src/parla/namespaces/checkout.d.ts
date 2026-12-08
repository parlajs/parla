import type { Namespace, NamespaceKind } from '@parlajs/solid';

export interface CheckoutKind extends NamespaceKind {
  readonly messages: { cart: { items: (params: { count: number }) => string } };
}

export declare const checkout: Namespace<'checkout', CheckoutKind, 'en' | 'it'>;
