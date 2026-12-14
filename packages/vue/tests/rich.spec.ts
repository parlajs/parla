import type { Catalog, Markup, Namespace, NamespaceKind } from '@parlajs/core';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';
import type { VNodeChild } from 'vue';

import { createParla, useParla } from '../src/index.ts';
import type { ParlaOptions } from '../src/index.ts';

interface LegalMessages<Node> {
  terms: (params: { link: Markup<Node> }) => Node;
  // `b` as the config's `markup` would declare it.
  hi: (params: { name: string; b?: Markup<Node>; link: Markup<Node>; i: Markup<Node> }) => Node;
}
interface LegalKind extends NamespaceKind {
  readonly messages: LegalMessages<this['node']>;
}

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

const legalIn =
  ([read, terms]: [string, string], [hi, bold, here]: [string, string, string]) =>
  async (): ReturnType<Namespace['load'][string]> =>
    Promise.resolve({
      default: ($) => ({
        terms: (p: Record<string, unknown>) => $.rich([read, $.tag(p, 'link', [terms])]),
        hi: (p: Record<string, unknown>) =>
          $.rich([
            hi,
            $.tag(p, 'b', [
              bold,
              $.tag(p, 'link', [here]),
              ' & ',
              $.tag(p, 'i', [$.str(p['name'])]),
            ]),
            '!',
          ]),
      }),
    });
const legal: Namespace<'legal', LegalKind, 'en' | 'it'> = {
  name: 'legal',
  load: {
    en: legalIn(['Read the ', 'terms'], ['Hi ', 'bold ', 'here']),
    it: legalIn(['Leggi i ', 'termini'], ['Ciao ', 'grassetto ', 'qui']),
  },
};

// Templates, as SFCs'.
const TermsLink = defineComponent({ template: '<a href="/terms"><slot /></a>' });
const Bold = defineComponent({ template: '<b><slot /></b>' });

const Terms = defineComponent({
  setup() {
    const { t } = useParla([legal]);
    const terms = (): VNodeChild => t.legal.terms({ link: TermsLink });
    return { terms };
  },
  template: '<p><component :is="terms" /></p>',
});

const Nested = defineComponent({
  setup() {
    const { t } = useParla([legal]);
    const hi = (): VNodeChild =>
      t.legal.hi({ name: 'Ann', b: Bold, link: TermsLink, i: (c) => h('i', [c]) });
    return { hi };
  },
  template: '<p><component :is="hi" /></p>',
});

enableAutoUnmount(afterEach);

describe('rich text', () => {
  it("renders a tag's component with its children in the default slot, in the locale switched to", async () => {
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([legal]);
    const wrapper = mount(Terms, { global: { plugins: [parla] } });
    expect(wrapper.get('p').text()).toBe('Read the terms');
    expect(wrapper.get('a').attributes('href')).toBe('/terms');
    expect(wrapper.get('a').text()).toBe('terms');
    await parla.switchLocale('it');
    await wrapper.vm.$nextTick();
    expect(wrapper.get('p').text()).toBe('Leggi i termini');
    expect(wrapper.get('a').text()).toBe('termini');
  });

  it('renders a component inside a component, beside a callback', async () => {
    const parla = createParla({ catalog: { ...catalog } });
    await parla.load([legal]);
    const wrapper = mount(Nested, { global: { plugins: [parla] } });
    expect(wrapper.get('p').text()).toBe('Hi bold here & Ann!');
    expect(wrapper.get('p > b > a[href="/terms"]').text()).toBe('here');
    expect(wrapper.get('p > b > i').text()).toBe('Ann');
    await parla.switchLocale('it');
    await wrapper.vm.$nextTick();
    expect(wrapper.get('p > b').text()).toBe('grassetto qui & Ann');
    expect(wrapper.get('p > b > a').text()).toBe('qui');
  });

  it('renders default markup from a component', async () => {
    // Without a catalog that declares `b`, `markup` is typed as absent.
    const options = { catalog: { ...catalog }, markup: { b: Bold } } as unknown as ParlaOptions;
    const parla = createParla(options);
    const t = await parla.load([legal]);
    const Hi = defineComponent({
      setup: () => (): VNodeChild =>
        h('p', [t.legal.hi({ name: 'Ann', link: (c) => c, i: (c) => c })]),
    });
    const wrapper = mount(Hi, { global: { plugins: [parla] } });
    expect(wrapper.get('p > b').text()).toBe('bold here & Ann');
  });
});
