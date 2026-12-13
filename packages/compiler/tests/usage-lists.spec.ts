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
