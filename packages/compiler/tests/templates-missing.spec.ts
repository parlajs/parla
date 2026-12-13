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
const SCRIPT = `import { useParla } from '@parlajs/vue';\n${IMPORTS}const { t } = useParla([a]);\nconst x = t.a;\n`;

/** A file per framework, whose script reads `a` once. */
const FILES = {
  astro: `---\n${SCRIPT}---\n<p>{t.a.x()}</p>`,
  svelte: `<script>\n${SCRIPT}</script>\n<p>{t.a.x()}</p>`,
  vue: `<script setup>\n${SCRIPT}</script>\n<template><p>{{ t.a.x() }}</p></template>`,
} as const;

const frameworks = Object.keys(FILES) as Array<keyof typeof FILES>;

describe('a template whose framework’s compiler is not installed', () => {
  it('counts what the file names as read, and names its framework', async () => {
    const scans = await Promise.all(
      frameworks.map(async (framework) => {
        const file = `A.${framework}`;
        const scan = await scanUsages({ path: file, text: FILES[framework] });
        const frozen = await frozenReads(file, FILES[framework]);
        return [scan.usages, [...scan.escaped], scan.missing, scan.unscanned, frozen];
      }),
    );
    expect(scans).toStrictEqual(
      frameworks.map((framework) => [[], ['a'], framework, undefined, []]),
    );
  });

  it('warns once per framework, naming its first file', async () => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(path.join(dir, 'src'), { recursive: true });
    for (const framework of frameworks) {
      for (const name of ['A', 'B']) {
        writeFileSync(path.join(dir, 'src', `${name}.${framework}`), FILES[framework]);
      }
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
      frameworks.map((framework) => ({
        level: 'warning',
        code: 'missing-parser',
        file: path.join(dir, `src/A.${framework}`),
        message: `${framework === 'astro' ? '`astro` 7.3 or later' : `\`${framework}\``} is not installed, so what each .${framework} file names counts as read`,
      })),
    ]);
  });
});
