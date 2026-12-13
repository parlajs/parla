import { describe, expect, it } from 'vitest';

import { scanUsages } from '../src/usage/scan.ts';

const IMPORTS = `import { a } from './parla/namespaces/a.js';
import { b } from './parla/namespaces/b.js';
`;

/** What a file reads, as `ns:key`, what it escapes, and whether it may read any namespace. */
function scanned(text: string): { keys: Array<string>; escaped: Array<string>; any: boolean } {
  const scan = scanUsages({ path: 'a.tsx', text: `${IMPORTS}${text}` });
  return {
    keys: scan.usages.map(({ namespace, key }) => `${namespace}:${key}`),
    escaped: [...scan.escaped],
    any: scan.reaches.includes(''),
  };
}

const loads = (text: string): ReadonlyArray<string> =>
  scanUsages({ path: 'a.ts', text: `${IMPORTS}${text}` }).sites.loads;

const each = (texts: ReadonlyArray<string>): Record<string, unknown> =>
  Object.fromEntries(texts.map((text) => [text, scanned(text)]));

const all = (texts: ReadonlyArray<string>, result: object): Record<string, unknown> =>
  Object.fromEntries(texts.map((text) => [text, result]));

/** What a file reads, as `ns:key`, `?` marking a read from a `t` of any namespace. */
const usages = (text: string): Array<string> =>
  scanUsages({ path: 'a.ts', text: `${IMPORTS}${text}` })
    .usages.filter(({ prefix }) => !prefix)
    .map(({ namespace, key, any }) => `${namespace}:${key}${any ? '?' : ''}`);

describe('lists the scan cannot read', () => {
  it('reads a `t` loaded from a list built elsewhere by the keys it reads', () => {
    const read = [
      "import { page } from './page.ts';\nconst { t } = useParla(page.namespaces);\nt.a.title();",
      'function Section({ namespaces }) {\n  const { t } = useParla(namespaces);\n  return t.a.title();\n}',
      'router.beforeEach(async (to) => {\n  const t = await parla.load(to.meta.namespaces);\n  t.a.title();\n});',
      'for (const r of routes) {\n  const { t } = useParla(r.namespaces);\n  t.a.title();\n}',
      'const { t } = useParla([...routes].flatMap((r) => r.namespaces));\nt.a.title();',
      'const o = { setup() {\n  const { t } = useParla(this.namespaces);\n  return t.a.title();\n} };',
      'const { a: m } = await parla.load(list);\nm.title();',
    ];
    expect(each(read)).toStrictEqual(all(read, { keys: ['a:title'], escaped: [], any: false }));
  });

  it('counts every namespace as read where such a `t` or its load goes on', () => {
    const passed = [
      'const { t } = useParla(page.namespaces);\nshow(t);',
      'show(useParla(page.namespaces));',
      'const parla2 = useParla(list);\nshow(parla2);',
      'export const loader = () => parla.load(page.namespaces);',
      'export const t = await parla.load(list);',
      'const p = parla.load(list);\np.then(show);',
      "createFileRoute('/')({ loader: () => parla.load(list) });",
    ];
    expect(each(passed)).toStrictEqual(all(passed, { keys: [], escaped: [], any: true }));
  });

  it('reads nothing from a load whose result is dropped, as a router guard’s', () => {
    const dropped = [
      'router.beforeResolve(async (to) => {\n  await parla.load(to.meta.namespaces ?? []);\n});',
      'router.beforeEach((to) => parla.load(to.meta.namespaces));',
      'router.beforeEach(function (to) {\n  return parla.load(to.meta.namespaces);\n});',
      "export const page = { path: '/', namespaces: [a, b] } as const;",
      'const page = <Section namespaces={[a, b]} />;',
      "const routes = [{ path: '/', meta: { namespaces: [a, b] } }];\ncreateRouter({ routes });",
      'const font = await document.fonts.load("1em serif");\nshow(font);',
    ];
    expect(each(dropped)).toStrictEqual(all(dropped, { keys: [], escaped: [], any: false }));
  });
});

describe('a `namespaces` option', () => {
  it('is named by its key, never by a name computed at run time', () => {
    const named = ["const page = { ['namespaces']: [a] };", "const page = { 'namespaces': [a] };"];
    const computed = 'const page = { [namespaces]: [a] };';
    expect([...named, computed].map((text) => [loads(text), scanned(text).escaped])).toStrictEqual([
      [['a'], []],
      [['a'], []],
      [[], ['a']],
    ]);
  });
});

describe('a load the scan follows', () => {
  it('reads the list a load takes first, whatever follows', () => {
    const read = [
      'router.beforeEach(async (to) => {\n  const t = await parla.load(to.meta.namespaces, to.params.locale);\n  t.a.title();\n});',
      'const t = parla.loaded(list, locale.value);\nt.a.title();',
      'parla.load(list, locale).then((t) => t.a.title());',
    ];
    expect(each(read)).toStrictEqual(all(read, { keys: ['a:title'], escaped: [], any: false }));
  });

  it('follows a hook or load past an alias, a wrapper or `bind`, and escapes `call`', () => {
    const read = [
      "import { useParla as useT } from '@parlajs/react';\nconst { t } = useT(p.namespaces);\nt.a.title();",
      "import * as P from '@parlajs/react';\nconst { t } = P.useParla(p.namespaces);\nt.a.title();",
      'const { load } = parla;\nconst t = await load(list);\nt.a.title();',
      'const { loaded: get } = parla;\nconst t = get(list);\nt.a.title();',
      'const t = await parla.load.bind(parla)(list);\nt.a.title();',
      'const t = await (parla.load)(list);\nt.a.title();',
      'const t = await parla.load!(list);\nt.a.title();',
    ];
    expect(each(read)).toStrictEqual(all(read, { keys: ['a:title'], escaped: [], any: false }));
    const passed = [
      "import { useParla as useT } from '@parlajs/react';\nshow(useT(p.namespaces));",
      'const { load } = parla;\nshow(load(list));',
      'const t = await parla.load.call(parla, list);\nt.a.title();',
    ];
    expect(each(passed)).toStrictEqual(all(passed, { keys: [], escaped: [], any: true }));
  });

  it('skips a load on what the file imports from a package other than Parla’s, or makes with `new`', () => {
    const skipped = [
      "import yaml from 'js-yaml';\nconst data = yaml.load(readFileSync('x.yml', 'utf8'));\ndata.user.name();",
      "import { load } from 'cheerio';\nshow(load(html));",
      'show(new Loader().load(url));',
    ];
    expect(each(skipped)).toStrictEqual(all(skipped, { keys: [], escaped: [], any: false }));
    // A receiver it cannot tell from a Parla instance still loads.
    const kept = [
      "import { parla } from './parla.ts';\nshow(parla.load(list));",
      "import { parla } from '@parlajs/x';\nshow(parla.load(list));",
      'show(store.load(id));',
    ];
    expect(each(kept)).toStrictEqual(all(kept, { keys: [], escaped: [], any: true }));
  });

  it('marks what a `t` of any namespace reads, in both readings of `t.value`', () => {
    expect(usages('const { t } = useParla(list);\nt.value.title();\nt.a.title();')).toStrictEqual([
      'value:title?',
      'a:title?',
    ]);
    expect(usages('const { t } = useParla(list);\nt.value.a.title();')).toStrictEqual([
      'a:title?',
      'value:a.title?',
    ]);
    expect(usages('const { t } = useParla([a]);\nt.value.a.title();')).toStrictEqual(['a:title']);
    expect(usages('const { a: m } = await parla.load(list);\nm.title();')).toStrictEqual([
      'a:title?',
    ]);
  });
});
