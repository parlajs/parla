import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { frozenReads } from '@parlajs/compiler/usage';
import type { CheckContext, FinderContext, Usage } from '@x18n/core';
import { describe, expect, it } from 'vitest';

import parla from '../src/index.ts';

const root = fileURLToPath(new URL('../../../.tmp/x18n-frozen', import.meta.url));

/** The text of each frozen read. */
const frozen = (file: string, text: string): Array<string> =>
  frozenReads(file, text).map(({ start, end }) => text.slice(start, end));

const imports = (adapter: string): string => `import { useParla } from '@parlajs/${adapter}';
import { checkout } from './parla/namespaces/checkout.js';
`;

describe('frozen namespaces', () => {
  it('flags Solid reads at the top of a component, not in JSX, memos or handlers', () => {
    const text = `${imports('solid')}
export function Cart() {
  const { t } = useParla([checkout]);
  const { checkout: texts } = t;
  const title = t.checkout.title();
  const messages = useParla([checkout]);
  const kept = messages.t.checkout;
  const memo = createMemo(() => t.checkout.title());
  const click = () => alert(t.checkout.pay());
  function Inner() {
    const { t } = useParla([checkout]);
    const inner = t.checkout;
    return null;
  }
  return <h1 title={t.checkout.title()}>{t.checkout.title()}<Child t={t} /></h1>;
}`;
    expect(frozen('Cart.tsx', text)).toStrictEqual([
      '{ checkout: texts }',
      't.checkout',
      'messages.t.checkout',
      't.checkout',
    ]);
  });

  it('flags a Vue script read outside a computed, never the template', () => {
    const text = `<script setup lang="ts">
${imports('vue')}
const { t } = await useParla([checkout]);
const texts = t.checkout;
const title = computed(() => t.checkout.title());
</script>

<template>
  <h1 :title="t.checkout.title()">{{ t.checkout.title() }}</h1>
</template>`;
    expect(frozen('Cart.vue', text)).toStrictEqual(['t.checkout']);
  });

  it('flags a Svelte script read outside $derived, never the markup', () => {
    const text = `<script lang="ts">
${imports('svelte')}
const { t: { checkout: nested } } = await useParla([checkout]);
const { t } = await useParla([checkout]);
const title = t.checkout.title();
const derived = $derived(t.checkout.title());
const by = $derived.by(() => t.checkout.title());
</script>

<h1>{t.checkout.title()}</h1>`;
    expect(frozen('Cart.svelte', text)).toStrictEqual(['{ checkout: nested }', 't.checkout']);
  });

  it('leaves React alone: a component renders anew', () => {
    const text = `${imports('react')}
export function Cart() {
  const { t } = useParla([checkout]);
  const { checkout: texts } = t;
  return <h1>{texts.title()}</h1>;
}`;
    expect(frozen('Cart.tsx', text)).toStrictEqual([]);
  });

  it('reports through x18n, from the files that hold Parla usages', async () => {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(path.join(root, 'src'), { recursive: true });
    const text = `${imports('vue')}const { t } = await useParla([checkout]);\nconst texts = t.checkout;\n`;
    writeFileSync(path.join(root, 'src/Cart.ts'), text);
    const plugin = parla({ configs: [] });
    const host = { root };
    await plugin.localeFinders?.[0]?.find({ host } as unknown as FinderContext);
    // A file deleted since the scan is skipped, and a usage of another kind is not read.
    const usages = [
      ...['src/Cart.ts', 'src/Gone.ts'].map((file) => ({ kind: 'accessor', path: file }) as Usage),
      { kind: 'call', path: 'src/Other.ts' } as Usage,
    ];
    const [check] = plugin.checks ?? [];
    // Before a config names the root, there is nowhere to read from.
    const [early] = parla({ configs: [] }).checks ?? [];
    expect([
      ...(early?.run({ usages: () => usages } as unknown as CheckContext) ?? []),
    ]).toStrictEqual([]);
    const found = [...(check?.run({ usages: () => usages } as unknown as CheckContext) ?? [])];
    const start = text.indexOf('t.checkout;');
    expect(found).toStrictEqual([
      expect.objectContaining({
        location: { path: 'src/Cart.ts', range: { start, end: start + 't.checkout'.length } },
      }),
    ]);
  });
});
