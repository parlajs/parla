import type { Markup, Namespace, NamespaceKind } from '@parlajs/svelte';

export interface CheckoutText {
  cart: { items: (params: { count: number }) => string };
}

export interface CheckoutMessages<Node> extends CheckoutText {
  terms: (params: { link: Markup<Node> }) => Node;
}

export interface CheckoutKind extends NamespaceKind {
  readonly messages: CheckoutMessages<this['node']>;
}

export declare const checkout: Namespace<'checkout', CheckoutKind, 'en' | 'it'>;
