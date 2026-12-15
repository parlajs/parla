import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { frozenReads } from '@parlajs/compiler/usage';
import type { CheckContext, FinderContext, ScanContext } from '@x18n/core';
import { describe, expect, it } from 'vitest';

import parla from '../src/index.ts';

const root = fileURLToPath(new URL('../../../.tmp/x18n-frozen', import.meta.url));

/** The text of each frozen read. */
async function frozen(file: string, text: string): Promise<Array<string>> {
  const reads = await frozenReads(file, text);
  return reads.map(({ start, end }) => text.slice(start, end));
}

const imports = (adapter: string): string => `import { useParla } from '@parlajs/${adapter}';
import { checkout } from './parla/namespaces/checkout.js';
`;

describe('frozen namespaces', () => {
  it('flags Solid reads at the top of a component, not in JSX, memos or handlers', async () => {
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
    await expect(frozen('Cart.tsx', text)).resolves.toStrictEqual([
      '{ checkout: texts }',
      't.checkout',
      'messages.t.checkout',
      't.checkout',
    ]);
  });

  it('flags a Vue script read outside a computed, never the template', async () => {
    const text = `<script setup lang="ts">
${imports('vue')}
const { t } = await useParla([checkout]);
const texts = t.checkout;
const title = computed(() => t.checkout.title());
</script>

<template>
  <h1 :title="t.checkout.title()">{{ t.checkout.title() }}</h1>
</template>`;
    await expect(frozen('Cart.vue', text)).resolves.toStrictEqual(['t.checkout']);
  });

  it('flags a Svelte script read outside $derived, never the markup', async () => {
    const text = `<script lang="ts">
${imports('svelte')}
const { t: { checkout: nested } } = await useParla([checkout]);
const { t } = await useParla([checkout]);
const title = t.checkout.title();
const derived = $derived(t.checkout.title());
const by = $derived.by(() => t.checkout.title());
</script>

<h1>{t.checkout.title()}</h1>`;
    await expect(frozen('Cart.svelte', text)).resolves.toStrictEqual([
      '{ checkout: nested }',
      't.checkout',
    ]);
  });

  it('leaves React alone: a component renders anew', async () => {
    const text = `${imports('react')}
export function Cart() {
  const { t } = useParla([checkout]);
  const { checkout: texts } = t;
  return <h1>{texts.title()}</h1>;
}`;
    await expect(frozen('Cart.tsx', text)).resolves.toStrictEqual([]);
  });

  it('reports through x18n what the scan found, in the files that still exist', async () => {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(path.join(root, 'src'), { recursive: true });
    const text = `${imports('vue')}const { t } = await useParla([checkout]);\nconst texts = t.checkout;\n`;
    const plugin = parla({ configs: [] });
    await plugin.localeFinders?.[0]?.find({ host: { root } } as unknown as FinderContext);
    const [scanner] = plugin.scanners ?? [];
    for (const file of ['src/Cart.ts', 'src/Gone.ts']) {
      // oxlint-disable-next-line no-await-in-loop -- two files, in turn
      await scanner?.scan({ path: file, text } as never, {} as ScanContext);
    }
    const [check] = plugin.checks ?? [];
    const ctx = {
      text: (file: string): string | undefined => (file === 'src/Cart.ts' ? text : undefined),
    };
    const found = [...(check?.run(ctx as unknown as CheckContext) ?? [])];
    const start = text.indexOf('t.checkout;');
    expect(found).toStrictEqual([
      expect.objectContaining({
        location: { path: 'src/Cart.ts', range: { start, end: start + 't.checkout'.length } },
      }),
    ]);
  });
});
