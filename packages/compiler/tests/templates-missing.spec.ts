import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { frozenReads, scanUsages } from '../src/usage/scan.ts';
import { usedKeys } from '../src/usage/used.ts';

// As an app that has not installed a framework's compiler.
vi.mock(import('../src/usage/parsers/peer.ts'), () => ({
  importPeer: vi.fn<() => Promise<unknown>>(async () => Promise.reject(new Error('not installed'))),
}));

const dir = fileURLToPath(new URL('../../../.tmp/templates-missing-test', import.meta.url));

const IMPORTS = "import { a } from './parla/namespaces/a.js';\n";
const SVELTE = `<script>\nimport { useParla } from '@parlajs/svelte';\n${IMPORTS}const { t } = useParla([a]);\nconst x = t.a;\n</script>\n<p>{t.a.x()}</p>`;

describe('a template whose framework’s compiler is not installed', () => {
  it('counts what the file names as read, and names its framework', async () => {
    const scan = await scanUsages({ path: 'A.svelte', text: SVELTE });
    expect([scan.usages, [...scan.escaped], scan.missing, scan.unscanned]).toStrictEqual([
      [],
      ['a'],
      'svelte',
      undefined,
    ]);
    await expect(frozenReads('A.svelte', SVELTE)).resolves.toStrictEqual([]);
  });

  it('warns once per framework, naming its first file', async () => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(path.join(dir, 'src'), { recursive: true });
    for (const file of ['A.svelte', 'B.svelte']) {
      writeFileSync(path.join(dir, 'src', file), SVELTE);
    }
    const usage = { include: ['src/**'], exclude: [], callees: ['useParla'] };
    const config = {
      root: dir,
      outDir: path.join(dir, 'src/parla'),
      namespaces: [],
      configFile: '',
    };
    const { used, diagnostics } = await usedKeys(usage, config);
    expect([[...used.keys()], diagnostics]).toStrictEqual([
      ['a'],
      [
        {
          level: 'warning',
          code: 'missing-parser',
          file: path.join(dir, 'src/A.svelte'),
          message: '`svelte` is not installed, so what each .svelte file names counts as read',
        },
      ],
    ]);
  });
});
