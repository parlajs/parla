import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { scanUsages } from '../src/usage/scan.ts';

const IMPORTS = `import { a } from './parla/namespaces/a.js';
import { b } from './parla/namespaces/b.js';
`;

const foreign = fileURLToPath(new URL('../../../.tmp/usage-foreign-test', import.meta.url));

/** What a file reads, as `ns:key`, what it escapes, and whether it may read any namespace. */
async function scanned(
  text: string,
  file = 'a.tsx',
): Promise<{ keys: Array<string>; escaped: Array<string>; any: boolean }> {
  const scan = await scanUsages({ path: file, text: `${IMPORTS}${text}` });
  return {
    keys: scan.usages.map(({ namespace, key }) => `${namespace}:${key}`),
    escaped: [...scan.escaped],
    any: scan.reaches.includes(''),
  };
}

async function loads(text: string): Promise<ReadonlyArray<string>> {
  const { sites } = await scanUsages({ path: 'a.ts', text: `${IMPORTS}${text}` });
  return sites.loads;
}

const each = async (
  texts: ReadonlyArray<string>,
  file?: string,
): Promise<Record<string, unknown>> =>
  Object.fromEntries(
    await Promise.all(texts.map(async (text) => [text, await scanned(text, file)] as const)),
  );

const all = (texts: ReadonlyArray<string>, result: object): Record<string, unknown> =>
  Object.fromEntries(texts.map((text) => [text, result]));

/** What a file reads, as `ns:key`, `?` marking a read from a `t` of any namespace. */
async function usages(text: string): Promise<Array<string>> {
  const scan = await scanUsages({ path: 'a.ts', text: `${IMPORTS}${text}` });
  return scan.usages
    .filter(({ prefix }) => !prefix)
    .map(({ namespace, key, any }) => `${namespace}:${key}${any ? '?' : ''}`);
}

describe('lists the scan cannot read', () => {
  it('reads a `t` loaded from a list built elsewhere by the keys it reads', async () => {
    const read = [
      "import { page } from './page.ts';\nconst { t } = useParla(page.namespaces);\nt.a.title();",
      'function Section({ namespaces }) {\n  const { t } = useParla(namespaces);\n  return t.a.title();\n}',
      'router.beforeEach(async (to) => {\n  const t = await parla.load(to.meta.namespaces);\n  t.a.title();\n});',
      'for (const r of routes) {\n  const { t } = useParla(r.namespaces);\n  t.a.title();\n}',
      'const { t } = useParla([...routes].flatMap((r) => r.namespaces));\nt.a.title();',
      'const o = { setup() {\n  const { t } = useParla(this.namespaces);\n  return t.a.title();\n} };',
      'const { a: m } = await parla.load(list);\nm.title();',
    ];
    await expect(each(read)).resolves.toStrictEqual(
      all(read, { keys: ['a:title'], escaped: [], any: false }),
    );
  });

  it('counts every namespace as read where such a `t` or its load goes on', async () => {
    const passed = [
      'const { t } = useParla(page.namespaces);\nshow(t);',
      'show(useParla(page.namespaces));',
      'const parla2 = useParla(list);\nshow(parla2);',
      'export const loader = () => parla.load(page.namespaces);',
      'export const t = await parla.load(list);',
      'const p = parla.load(list);\np.then(show);',
      "createFileRoute('/')({ loader: () => parla.load(list) });",
    ];
    await expect(each(passed)).resolves.toStrictEqual(
      all(passed, { keys: [], escaped: [], any: true }),
    );
  });

  it('reads nothing from a load whose result is dropped, as a router guard’s', async () => {
    const dropped = [
      'router.beforeResolve(async (to) => {\n  await parla.load(to.meta.namespaces ?? []);\n});',
      'router.beforeEach((to) => parla.load(to.meta.namespaces));',
      'router.beforeEach(function (to) {\n  return parla.load(to.meta.namespaces);\n});',
      "export const page = { path: '/', namespaces: [a, b] } as const;",
      'const page = <Section namespaces={[a, b]} />;',
      "const routes = [{ path: '/', meta: { namespaces: [a, b] } }];\ncreateRouter({ routes });",
      'const font = await document.fonts.load("1em serif");\nshow(font);',
    ];
    await expect(each(dropped)).resolves.toStrictEqual(
      all(dropped, { keys: [], escaped: [], any: false }),
    );
  });
});

describe('a `namespaces` option', () => {
  it('is named by its key, never by a name computed at run time', async () => {
    const named = ["const page = { ['namespaces']: [a] };", "const page = { 'namespaces': [a] };"];
    const computed = 'const page = { [namespaces]: [a] };';
    await expect(
      Promise.all(
        [...named, computed].map(async (text) => {
          const { escaped } = await scanned(text);
          return [await loads(text), escaped];
        }),
      ),
    ).resolves.toStrictEqual([
      [['a'], []],
      [['a'], []],
      [[], ['a']],
    ]);
  });
});

describe('a load the scan follows', () => {
  it('counts every key as read where an app’s own hook returns `t` itself', async () => {
    const text = `${IMPORTS}const t = useT([a, b]);\nt.a.title();`;
    const { usages: found, escaped } = await scanUsages({ path: 'a.ts', text }, new Set(['useT']));
    expect({ found, escaped: [...escaped] }).toStrictEqual({ found: [], escaped: ['a', 'b'] });
  });

  it('reads the list a load takes first, whatever follows', async () => {
    const read = [
      'router.beforeEach(async (to) => {\n  const t = await parla.load(to.meta.namespaces, to.params.locale);\n  t.a.title();\n});',
      'const t = parla.loaded(list, locale.value);\nt.a.title();',
      'parla.load(list, locale).then((t) => t.a.title());',
    ];
    await expect(each(read)).resolves.toStrictEqual(
      all(read, { keys: ['a:title'], escaped: [], any: false }),
    );
  });

  it('follows a hook or load past an alias, a wrapper or `bind`, and escapes `call`', async () => {
    const read = [
      "import { useParla as useT } from '@parlajs/react';\nconst { t } = useT(p.namespaces);\nt.a.title();",
      "import * as P from '@parlajs/react';\nconst { t } = P.useParla(p.namespaces);\nt.a.title();",
      'const { load } = parla;\nconst t = await load(list);\nt.a.title();',
      'const { loaded: get } = parla;\nconst t = get(list);\nt.a.title();',
      'const t = await parla.load.bind(parla)(list);\nt.a.title();',
      'const t = await (parla.load)(list);\nt.a.title();',
      'const t = await parla.load!(list);\nt.a.title();',
    ];
    await expect(each(read)).resolves.toStrictEqual(
      all(read, { keys: ['a:title'], escaped: [], any: false }),
    );
    const passed = [
      "import { useParla as useT } from '@parlajs/react';\nshow(useT(p.namespaces));",
      'const { load } = parla;\nshow(load(list));',
      'const t = await parla.load.call(parla, list);\nt.a.title();',
    ];
    await expect(each(passed)).resolves.toStrictEqual(
      all(passed, { keys: [], escaped: [], any: true }),
    );
  });

  it('skips a load on an installed package that depends on no Parla package, or made with `new`', async () => {
    rmSync(foreign, { recursive: true, force: true });
    const manifests: Record<string, object> = {
      'node_modules/js-yaml': { dependencies: { argparse: '2' } },
      'node_modules/argparse': {},
      'node_modules/cheerio': { peerDependencies: { missing: '1' } },
      'node_modules/@acme/published': { dependencies: { '@parlajs/react': '0' } },
      'node_modules/wrapper': { dependencies: { '@acme/published': '1' } },
      'packages/i18n': {},
    };
    for (const [folder, manifest] of Object.entries(manifests)) {
      mkdirSync(path.join(foreign, folder), { recursive: true });
      writeFileSync(path.join(foreign, folder, 'package.json'), JSON.stringify(manifest));
    }
    // A workspace package, as pnpm links one.
    symlinkSync('../../packages/i18n', path.join(foreign, 'node_modules/@acme/i18n'));
    const file = path.join(foreign, 'src/a.ts');
    const skipped = [
      "import yaml from 'js-yaml';\nconst data = yaml.load(readFileSync('x.yml', 'utf8'));\ndata.user.name();",
      "import { load } from 'cheerio';\nshow(load(html));",
      'show(new Loader().load(url));',
    ];
    await expect(each(skipped, file)).resolves.toStrictEqual(
      all(skipped, { keys: [], escaped: [], any: false }),
    );
    // A receiver it cannot tell from a Parla instance still loads.
    const kept = [
      "import { parla } from './parla.ts';\nshow(parla.load(list));",
      "import { parla } from '@parlajs/x';\nshow(parla.load(list));",
      "import { parla } from '@acme/i18n';\nshow(parla.load(list));",
      "import { parla } from '@acme/published';\nshow(parla.load(list));",
      "import { parla } from 'wrapper';\nshow(parla.load(list));",
      "import { parla } from '@acme/alias';\nshow(parla.load(list));",
      'show(store.load(id));',
    ];
    await expect(each(kept, file)).resolves.toStrictEqual(
      all(kept, { keys: [], escaped: [], any: true }),
    );
  });

  it('scans lists that never close in linear time', async () => {
    const start = performance.now();
    await expect(loads(`/*${'\tnamespaces={{|'.repeat(14_000)}*/`)).resolves.toStrictEqual([]);
    // Each list was read to the end of the file: this took 3 s.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('marks what a `t` of any namespace reads, in both readings of `t.value`', async () => {
    await expect(
      usages('const { t } = useParla(list);\nt.value.title();\nt.a.title();'),
    ).resolves.toStrictEqual(['value:title?', 'a:title?']);
    await expect(
      usages('const { t } = useParla(list);\nt.value.a.title();'),
    ).resolves.toStrictEqual(['a:title?', 'value:a.title?']);
    await expect(usages('const { t } = useParla([a]);\nt.value.a.title();')).resolves.toStrictEqual(
      ['a:title'],
    );
    await expect(
      usages('const { a: m } = await parla.load(list);\nm.title();'),
    ).resolves.toStrictEqual(['a:title?']);
  });
});
