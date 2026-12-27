import type { Check, CheckContext, ScanContext } from '@x18n/core';
import { describe, expect, it } from 'vitest';

import parla from '../src/index.ts';

const FILE = 'src/Cart.tsx';
const TEXT = `import { cart } from './parla/namespaces/cart.js';
import { shop } from './parla/namespaces/shop.js';
const { t } = useParla([cart, shop]);
t.cart.title();
`;

describe('unused namespaces', () => {
  it('flags a namespace a useParla lists and never reads, until its file is deleted', async () => {
    const plugin = parla({ configs: [] });
    const check = plugin.checks?.find(({ id }) => id === 'parla-unused-namespace') as Check;
    await plugin.scanners?.[0]?.scan({ path: FILE, text: TEXT } as never, {} as ScanContext);
    const run = (text: string | undefined): Array<unknown> => [
      ...check.run({ text: () => text } as unknown as CheckContext),
    ];
    const start = TEXT.indexOf('shop]');
    expect(run(TEXT)).toStrictEqual([
      {
        message: 'Nothing here reads "shop" from `t`: take it out of the list.',
        location: { path: FILE, range: { start, end: start + 4 } },
      },
    ]);
    expect(run(undefined)).toStrictEqual([]);
  });
});
