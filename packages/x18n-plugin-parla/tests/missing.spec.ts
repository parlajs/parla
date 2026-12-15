import type { Check, CheckContext, ScanContext } from '@x18n/core';
import { describe, expect, it, vi } from 'vitest';

import parla from '../src/index.ts';

// As an app that has not installed a framework's compiler.
vi.mock(import('../../compiler/src/usage/parsers/peer.ts'), () => ({
  importPeer: vi.fn<() => Promise<unknown>>(async () => Promise.reject(new Error('not installed'))),
}));

const svelte = `<script>\nimport { a } from './parla/namespaces/a.js';\nconst { t } = useParla([a]);\n</script>\n<p>{t.a.x()}</p>`;

/** A file's text, but for one deleted since its scan. */
const text = (path: string): string | undefined =>
  path === 'src/Gone.svelte' ? undefined : svelte;

describe('a framework whose compiler is not installed', () => {
  it('warns once, at a file that still exists, and keeps what the file names', async () => {
    const plugin = parla({ configs: [] });
    const [scanner] = plugin.scanners ?? [];
    const check = plugin.checks?.find(({ id }) => id === 'parla-missing-parser') as Check;
    const files = ['src/Gone.svelte', 'src/A.svelte', 'src/B.svelte', 'src/c.ts'];
    const scans = await Promise.all(
      files.map(async (path) => scanner?.scan({ path, text: svelte } as never, {} as ScanContext)),
    );
    expect(scans[1]?.usages.map(({ namespace, dynamic }) => [namespace, dynamic])).toStrictEqual([
      ['a', 'prefix'],
    ]);
    expect([...check.run({ text } as unknown as CheckContext)]).toStrictEqual([
      {
        message: '`svelte` is not installed, so what each .svelte file names counts as read',
        location: { path: 'src/A.svelte', range: { start: 0, end: 0 } },
      },
    ]);
  });
});
