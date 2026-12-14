import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type { FinderContext, ScanContext } from '@x18n/core';
import { beforeAll, describe, expect, it } from 'vitest';

import parla from '../src/index.ts';

const root = fileURLToPath(new URL('../../../.tmp/x18n-unfollowed-test', import.meta.url));
const icu = pathToFileURL(fileURLToPath(new URL('../../format-icu/src/index.ts', import.meta.url)));

const IMPORTS = `import { a } from './parla/namespaces/a.js';
import { b } from './parla/namespaces/b.js';
`;

const plugin = parla({ configs: ['parla.config.ts'] });
// The config is given, so the finder globs for none.
const glob = async (): Promise<Array<string>> => Promise.resolve([]);

/** Writes a config of namespaces `a` and `b`, and loads it into `plugin`. */
async function setUp(): Promise<void> {
  rmSync(root, { recursive: true, force: true });
  mkdirSync(path.join(root, 'locales/en'), { recursive: true });
  const namespaces = {
    a: { format: 'icu', path: 'locales/{locale}/a.json' },
    b: { format: 'icu', path: 'locales/{locale}/b.json' },
  };
  writeFileSync(
    path.join(root, 'parla.config.ts'),
    `import { icu } from '${icu.href}';\nexport default { locales: ['en'], namespaces: ${JSON.stringify(namespaces).replaceAll('"icu"', 'icu')} };\n`,
  );
  writeFileSync(path.join(root, 'locales/en/a.json'), '{ "title": "T", "other": "O" }');
  writeFileSync(path.join(root, 'locales/en/b.json'), '{ "hello": "H" }');
  const read = async (file: string): Promise<string> => readFile(path.join(root, file), 'utf8');
  const host = { root, glob, readFile: read };
  await plugin.localeFinders?.[0]?.find({ host } as unknown as FinderContext);
}

/** Each file's usages, as `ns:raw`, a prefix ending in `*`. */
async function usages(texts: ReadonlyArray<string>): Promise<Record<string, Array<string>>> {
  const [scanner] = plugin.scanners ?? [];
  const entries = await Promise.all(
    texts.map(async (text) => {
      const result = await scanner?.scan({ path: 'src/App.tsx', text } as never, {} as ScanContext);
      const found = (result?.usages ?? []).map(
        ({ namespace, raw, dynamic }) => `${namespace}:${raw}${dynamic === 'prefix' ? '*' : ''}`,
      );
      return [text, found] as const;
    }),
  );
  return Object.fromEntries(entries);
}

describe('namespaces read where the scan cannot follow', () => {
  beforeAll(setUp);

  it('counts every key of each as used, so x18n deletes none', async () => {
    const texts = [
      'const { t } = useParla([a]);\nshow(t);',
      'const { t } = useParla([a]);\nconst page = <Child t={t} />;',
      'export function useA() {\n  return useParla([a]);\n}',
      'const list = [a];\nconst { t } = useParla(list);\nt.a.title();',
    ].map((text) => `${IMPORTS}${text}`);
    await expect(usages(texts)).resolves.toStrictEqual({
      [texts[0] ?? '']: ['a:*'],
      [texts[1] ?? '']: ['a:*'],
      [texts[2] ?? '']: ['a:*'],
      [texts[3] ?? '']: ['a:title', 'a:*'],
    });
  });

  it('counts every namespace of a config as used where a built path may load it', async () => {
    const texts = [
      "export const all = import.meta.glob('./parla/namespaces/*.js');",
      'const { t } = useParla(page.namespaces);\nshow(t);',
      "export const pages = import.meta.glob('./pages/*.tsx');",
    ];
    await expect(usages(texts)).resolves.toStrictEqual({
      [texts[0] ?? '']: ['a:*', 'b:*'],
      [texts[1] ?? '']: ['a:*', 'b:*'],
      [texts[2] ?? '']: [],
    });
  });
});
