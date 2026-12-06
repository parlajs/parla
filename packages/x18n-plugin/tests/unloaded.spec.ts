import type { Check, CheckContext, ScanContext } from '@x18n/core';
import { describe, expect, it } from 'vitest';

import parla from '../src/index.ts';

const imports = `import { cart } from './parla/namespaces/cart.js';
import { shop } from './parla/namespaces/shop.js';
`;

const vue = (script: string, template = ''): string =>
  `<script setup lang="ts">\nimport { ParlaLoad, useParla } from '@parlajs/vue';\n${imports}${script}\n</script>\n\n<template>${template}</template>\n`;

/** Scans `files` in order, then reports each unloaded read as `path: text`; `gone` were deleted since. */
async function unloaded(
  files: ReadonlyArray<readonly [string, string]>,
  { gone = [] }: { gone?: ReadonlyArray<string> } = {},
): Promise<Array<string>> {
  const plugin = parla({ configs: [] });
  const [scanner] = plugin.scanners ?? [];
  const check = plugin.checks?.find(({ id }) => id === 'parla-unloaded-namespace') as Check;
  const texts = new Map(files);
  // In order: a file scanned again replaces its sites.
  await Promise.all(
    files.map(async ([path, text]) => scanner?.scan({ path, text } as never, {} as ScanContext)),
  );
  const text = (path: string): string | undefined =>
    gone.includes(path) ? undefined : texts.get(path);
  return [...check.run({ text } as unknown as CheckContext)].map(
    ({ location }) =>
      `${location?.path}: ${text(location?.path ?? '')?.slice(location?.range.start, location?.range.end)}`,
  );
}

const router = (list: string): readonly [string, string] => [
  'src/router.ts',
  `${imports}await parla.load([${list}]);`,
];

describe('unloaded namespaces', () => {
  it('flags what a Vue useParla reads and no load names', async () => {
    const found = await unloaded([
      ['src/router.ts', `${imports}export const loader = () => parla.load([shop]);`],
      ['src/Cart.vue', vue('const { t } = useParla([shop, cart]);')],
    ]);
    expect(found).toStrictEqual(['src/Cart.vue: cart']);
  });

  it('counts a <ParlaLoad> in Vue or Svelte markup, a JSX prop and a namespaces option', async () => {
    const svelte = `<script lang="ts">\nimport { useParla } from '@parlajs/svelte';\n${imports}const { t } = useParla([cart, shop]);\n</script>\n`;
    const found = await unloaded([
      ['src/App.vue', vue('', '<ParlaLoad :namespaces="[cart]"><Page /></ParlaLoad>')],
      [
        'src/App.svelte',
        `<script lang="ts">\n${imports}</script>\n<ParlaLoad namespaces={[shop]} />`,
      ],
      ['src/Page.svelte', svelte],
    ]);
    expect(found).toStrictEqual([]);
    const elsewhere = await unloaded([
      [
        'src/routes.ts',
        `${imports}export const routes = [{ path: '/', meta: { namespaces: [cart] } }];`,
      ],
      ['src/App.tsx', `${imports}export const App = () => <ParlaLoad namespaces={[shop]} />;`],
      ['src/Page.svelte', svelte],
    ]);
    expect(elsewhere).toStrictEqual([]);
  });

  it('leaves React and Solid alone: their useParla loads', async () => {
    const found = await unloaded([
      ['src/Cart.tsx', `import { useParla } from '@parlajs/react';\n${imports}useParla([cart]);`],
      ['src/Shop.tsx', `import { useParla } from '@parlajs/solid';\n${imports}useParla([shop]);`],
    ]);
    expect(found).toStrictEqual([]);
  });

  it('forgets the loads of a file deleted or rescanned since', async () => {
    const page: readonly [string, string] = ['src/Cart.vue', vue('useParla([cart]);')];
    await expect(
      unloaded([router('cart'), page], { gone: ['src/router.ts'] }),
    ).resolves.toStrictEqual(['src/Cart.vue: cart']);
    await expect(unloaded([router('cart'), page, router('shop')])).resolves.toStrictEqual([
      'src/Cart.vue: cart',
    ]);
  });
});
