import { chmodSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { beforeEach, describe, expect, it } from 'vitest';

import { build } from '../src/build.ts';
import type { BuildResult } from '../src/build.ts';
import { runCommand } from '../src/command.ts';
import type { Diagnostic } from '../src/diagnostics.ts';
import { mentionedNamespaces } from '../src/usage/namespaces.ts';
import { frozenReads, scanUsages } from '../src/usage/scan.ts';
import { readsOf } from '../src/usage/used.ts';

import { FORMATS } from './fixture-config.ts';

// Glob characters in the root, which a glob must not read as a pattern.
const dir = fileURLToPath(new URL('../../../.tmp/usage-test [acme]+(1)', import.meta.url));
const format = path.join(dir, '../usage-test-format/counted.js');
// Beside the root, which an include may reach.
const shared = path.join(dir, '../usage-test-shared');
// Outside the config's folder, so importing the config again keeps the same format object.
const COUNTED = `${FORMATS}export const counted = { name: 'counted', parse: (source) => { globalThis.parlaUsageTest.push(source); return icu.parse(source); } };\n`;
const parsed = globalThis as { parlaUsageTest?: Array<string> };

function put(file: string, content: unknown): void {
  const target = path.join(dir, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content));
}

const read = (file: string): string => readFileSync(path.join(dir, 'src/parla', file), 'utf8');

function config(usage: object): void {
  put(
    'parla.config.ts',
    `import { counted } from '${pathToFileURL(format).href}';
export default { locales: ['en', 'it'], namespaces: { a: { format: counted, path: '{locale}/a.json' }, b: { format: counted, path: '{locale}/b.json' } }, usage: ${JSON.stringify(usage)} };\n`,
  );
}

const APP = `import { a } from './parla/namespaces/a.js';
import { b } from './parla/namespaces/b.js';

export function App({ code }: { code: 'x' | 'y' }) {
  const { t } = useParla([a, b]);
  return t.a.title() + t.a.errors[code]({ n: 1 }) + t.b.hello();
}
`;

const IMPORTS = `import { a } from './parla/namespaces/a.js';
import { b } from './parla/namespaces/b.js';
`;

async function escaped(text: string, callees?: ReadonlySet<string>): Promise<Array<string>> {
  const scan = await scanUsages({ path: 'a.tsx', text: `${IMPORTS}${text}` }, callees);
  return [...scan.escaped];
}

/** The keys a file reads, called or not, and what it escapes. */
async function scanned(
  file: string,
  text: string,
): Promise<{ keys: Array<string>; escaped: Array<string> }> {
  const scan = await scanUsages({ path: file, text });
  return {
    keys: [...new Set(scan.usages.filter(({ key }) => key).map(({ key }) => key))],
    escaped: [...scan.escaped],
  };
}

/** `scanned`'s escaped namespaces. */
async function escapedIn(file: string, text: string): Promise<Array<string>> {
  const scan = await scanned(file, text);
  return scan.escaped;
}

/** `scanned`'s keys. */
async function keysIn(file: string, text: string): Promise<Array<string>> {
  const scan = await scanned(file, text);
  return scan.keys;
}

/** `scanned` of each text, by text, so a failure names it. */
const scannedEach = async (
  file: string,
  texts: ReadonlyArray<string>,
): Promise<Record<string, { keys: Array<string>; escaped: Array<string> }>> =>
  Object.fromEntries(
    await Promise.all(texts.map(async (text) => [text, await scanned(file, text)] as const)),
  );

/** `scannedEach`'s result when each text reads `result`. */
const allRead = (texts: ReadonlyArray<string>, result: object): Record<string, unknown> =>
  Object.fromEntries(texts.map((text) => [text, result]));

const VUE_SCRIPT = `<script setup lang="ts">
import { a } from './parla/namespaces/a.js';
const { t } = useParla([a]);
</script>
`;

/** What a file reads, as `key` or `key*` for a group. */
async function keys(text: string): Promise<Array<string>> {
  const { usages } = await scanUsages({ path: 'a.tsx', text: `${IMPORTS}${text}` });
  return usages.map(({ key, prefix }) => `${key}${prefix ? '*' : ''}`);
}

/** The folders a file's loaders may reach, as written. */
async function reaches(text: string): Promise<ReadonlyArray<string>> {
  const scan = await scanUsages({ path: 'a.ts', text: `${IMPORTS}${text}` });
  return scan.reaches;
}

/** Each text's reached folders, by text, so a failure names it. */
const reachesEach = async (
  pairs: Array<[string, Array<string>]>,
): Promise<Record<string, ReadonlyArray<string>>> =>
  Object.fromEntries(
    await Promise.all(pairs.map(async ([text]) => [text, await reaches(text)] as const)),
  );

/** Each text's escaped namespaces, by text, so a failure names it. */
const escapedEach = async (texts: Array<string>): Promise<Record<string, Array<string>>> =>
  Object.fromEntries(
    await Promise.all(texts.map(async (text) => [text, await escaped(text)] as const)),
  );

const unused = ({ diagnostics }: BuildResult): Array<string> =>
  diagnostics.filter((d) => d.code === 'unused-key').map((d) => `${d.namespace}:${d.key}`);

const unfollowed = ({ diagnostics }: BuildResult): Array<Diagnostic> =>
  diagnostics.filter((d) => d.code === 'unfollowed-read');

/** `unfollowed-read` for a namespace `src/Hoisted.tsx` reads, and `more` files. */
const readByHoisted = (namespace: string, more: string): Diagnostic => ({
  level: 'info',
  code: 'unfollowed-read',
  namespace,
  file: path.join(dir, 'src/Hoisted.tsx'),
  message: `read where the scan cannot follow, and ${more}, so every key counts as read`,
});

/** A build reporting unused keys, as `check --unused`, and the messages it compiled. */
async function rebuild(): Promise<{ result: BuildResult; sources: Array<string> }> {
  parsed.parlaUsageTest = [];
  const result = await build({ cwd: dir, unused: true });
  return { result, sources: parsed.parlaUsageTest };
}

function fixture(): void {
  rmSync(dir, { recursive: true, force: true });
  rmSync(path.dirname(format), { recursive: true, force: true });
  rmSync(shared, { recursive: true, force: true });
  mkdirSync(path.dirname(format), { recursive: true });
  writeFileSync(format, COUNTED);
  put('package.json', '{ "type": "module" }');
  for (const locale of ['en', 'it']) {
    put(`${locale}/a.json`, {
      title: `Title ${locale}`,
      gone: `Gone {n, number, ::currency/EUR} ${locale}`,
      errors: { x: 'X {n}', y: 'Y {n}' },
      extra: { p: `P ${locale}` },
    });
    put(`${locale}/b.json`, { hello: `Hello ${locale}`, bye: `Bye ${locale}` });
  }
  put('src/App.tsx', APP);
  put('src/skipped/Other.tsx', APP.replace('t.b.hello()', 't.b.bye()'));
}

describe(scanUsages, () => {
  beforeEach(fixture);

  it('finds calls, groups read by a key chosen at run time, and namespaces passed on', async () => {
    const { usages } = await scanUsages({
      path: 'a.tsx',
      text: `import { a } from './parla/namespaces/a.js';
const { t } = useParla([a]);
t.a.title({ n: 1 });
t.a.errors[code]();
show(t.a);`,
    });
    expect(
      usages.map(({ key, prefix, call }) => [key, prefix, call?.params ?? null]),
    ).toStrictEqual([
      ['title', false, ['n']],
      ['errors', true, null],
      ['', true, null],
    ]);
  });

  it('finds namespaces read where it cannot follow', async () => {
    await expect(escaped('const { t } = useParla([a]);\nt.a.title();')).resolves.toStrictEqual([]);
    await expect(escaped('const list = [a];\nuseParla(list);')).resolves.toStrictEqual(['a']);
    await expect(escaped('const { t } = useParla([a, b]);\nshow(t);')).resolves.toStrictEqual([
      'a',
      'b',
    ]);
    await expect(escaped('const parla = useParla([a]);\nshow(parla.t);')).resolves.toStrictEqual([
      'a',
    ]);
    await expect(
      escaped('const parla = useParla([a]);\nparla.t.a.title();'),
    ).resolves.toStrictEqual([]);
    await expect(
      escaped('const parla = useParla([a]);\nshow(parla, parla.ready);'),
    ).resolves.toStrictEqual(['a']);
    await expect(
      escaped('let later;\n(0, useParla)([a]);\nuseParla();\nconst { t } = useParla([b, , b]);'),
    ).resolves.toStrictEqual(['a']);
    await expect(escaped('const { t } = useT([a]);\nt.a.title();')).resolves.toStrictEqual(['a']);
    await expect(
      escaped('const { t } = useT([a]);\nt.a.title();', new Set(['useT'])),
    ).resolves.toStrictEqual([]);
    await expect(escaped("import * as all from './parla/namespaces/c.js';")).resolves.toStrictEqual(
      ['c'],
    );
    await expect(escaped("export { c } from './parla/namespaces/c';")).resolves.toStrictEqual([
      'c',
    ]);
    await expect(escaped("await import('./parla/namespaces/c.js');")).resolves.toStrictEqual(['c']);
    await expect(escaped("export * from './parla/namespaces/c.js';")).resolves.toStrictEqual(['c']);
    await expect(escaped("require('./parla/namespaces/c');")).resolves.toStrictEqual(['c']);
    await expect(
      Promise.all(
        ['c.ts', 'c.mjs', 'c.d.ts', 'c.js?v=1', 'c.tsx#x'].map(async (file) =>
          escaped(`await import('./parla/namespaces/${file}');`),
        ),
      ),
    ).resolves.toStrictEqual([['c'], ['c'], ['c'], ['c'], ['c']]);
    await expect(escaped("lazy(() => import('#ns/c.js?v=1'));")).resolves.toStrictEqual(['c']);
    await expect(
      escaped("import mod = require('./parla/namespaces/c.js');"),
    ).resolves.toStrictEqual(['c']);
    await expect(
      escaped("const req = createRequire(import.meta.url);\nreq('./parla/namespaces/c.js');"),
    ).resolves.toStrictEqual(['c']);
    expect(
      mentionedNamespaces("from '../parla/namespaces/c.d.ts';\n'../parla/namespaces/d.js?v=1'"),
    ).toStrictEqual(['c', 'd']);
    await expect(
      escaped("import { c } from '#ns/c';\nconst { t } = useParla([c]);"),
    ).resolves.toStrictEqual([]);
    await expect(
      reaches("import { c } from '#ns/c';\nconst { t } = useParla([c]);"),
    ).resolves.toStrictEqual(['']);
    await expect(
      escaped('const { t } = useParla([a]);\n<p><t.a.title /></p>;'),
    ).resolves.toStrictEqual(['a']);
    await expect(
      escaped('namespace N {\n  const { t } = useParla([a]);\n  show(t);\n}'),
    ).resolves.toStrictEqual(['a']);
    await expect(escaped('const { t } = useParla([a]);\nt!.a.title();')).resolves.toStrictEqual([]);
    const typed = 'function f(t: Translations<typeof a>, u: Translations<typeof b>) {';
    await expect(
      escapedEach([
        `${typed}\n  return show(...arguments);\n}`,
        `${typed}\n  return () => show(arguments[0]);\n}`,
        `${typed}\n  return t.a.title() + u.b.hello();\n}`,
      ]),
    ).resolves.toStrictEqual({
      [`${typed}\n  return show(...arguments);\n}`]: ['a', 'b'],
      [`${typed}\n  return () => show(arguments[0]);\n}`]: ['a', 'b'],
      [`${typed}\n  return t.a.title() + u.b.hello();\n}`]: [],
    });
  });

  it('finds the folders a module path built at run time may load from', async () => {
    const pairs: Array<[string, Array<string>]> = [
      [`await import(\`./parla/namespaces/\${name}.js\`);`, ['./parla/namespaces/']],
      ["require('./parla/namespaces/check' + name);", ['./parla/namespaces/']],
      ["req('./parla/namespaces/' + name + '.js');", ['./parla/namespaces/']],
      ["fetch('https://cdn/namespaces/' + name);", []],
      ["import.meta.glob(['../parla/**/*.js', '!../parla/x.js']);", ['../parla/']],
      ["import.meta.glob('/src/parla/namespaces/*.js');", ['/src/parla/namespaces/']],
      [
        String.raw`require.context('../parla/namespaces', false, /\.js$/);`,
        ['../parla/namespaces/'],
      ],
      ["import.meta.webpackContext('./parla');", ['./parla/']],
      [`import(\`\${NS}/\${name}.js\`);`, ['']],
      ["import(path.join(root, 'parla/namespaces', name));", ['']],
      ["import('#ns/checkout');", []],
      ["import('@/pages/About');", []],
      [`import(\`@/\${page}\`);`, ['']],
      ["import('#ns');", ['']],
      ["import('./pages/Home.tsx');", []],
      ["glob('./parla/namespaces/*.js');", ['./parla/namespaces/']],
    ];
    await expect(reachesEach(pairs)).resolves.toStrictEqual(Object.fromEntries(pairs));
  });

  it('follows a name declared below its use, and Svelte’s `$derived`', async () => {
    const hoisted = `${IMPORTS}export async function title() {
  const t = await ready;
  return t.a.title();
}
const ready = parla.load([a]);`;
    await expect(scanned('a.ts', hoisted)).resolves.toStrictEqual({ keys: ['title'], escaped: [] });
    const derived = `<script>\n${IMPORTS}const t = $derived(await parla.load([a]));\nconst u = $derived(parla.loaded([b]));\n</script>\n{t.a.title()}{u.b.hello()}`;
    await expect(scanned('A.svelte', derived)).resolves.toStrictEqual({
      keys: ['title', 'hello'],
      escaped: [],
    });
  });

  it('finds a load whose result goes where it cannot follow', async () => {
    const passedOn = [
      'export const getT = () => parla.load([a]);',
      'export const t = await parla.load([a]);',
      'const t = use(parla.load([a]));',
      'parla.load([a]).then(setT);',
      'useParla([a]).t.a.title();',
      'let t;\nt = await parla.load([a]);',
      'const [t] = await Promise.all([parla.load([a])]);',
      'const { t: { a: m } } = useParla([a]);',
      'const { a: { title } } = await parla.load([a]);',
      'const { ...rest } = await parla.load([a]);',
      'const { [k]: m } = await parla.load([a]);',
      'useParla([a]).then(({ t }) => t.a.title());',
      'const pending = useParla([a]);\npending.then(({ t }) => t.a.title());',
      'parla.load([a]).then(({ a: { title } }) => title());',
      'const p = parla.load([a]);\nshow(p);',
      'const p = parla.load([a]);\np.then(setT);',
      'function C({ list = [a] }) {\n  const { t } = useParla(list);\n}',
      'function f(t = parla.loaded([a])) {\n  return t.a.title();\n}',
      'const t = parla.loaded([a]);\nfunction C({ m = t }) {\n  return m.a.title();\n}',
    ];
    const followed = [
      'parla.load([a]).then((t) => t.a.title());',
      'const p = parla.load([a]);\np.then((t) => t.a.title());',
      'const p = parla.load([a]);\nconst t = await p;\nt.a.title();',
      'parla.load([a]).then(({ a: m }) => m.title());',
      'const { t } = await useParla([a]);\nt.a.title();',
      'const t = await parla.load([a, common]);\nt.a.title();',
      'const t = await parla.load([a, ...more]);\nt.a.title();',
    ];
    await expect(escapedEach(passedOn)).resolves.toStrictEqual(
      Object.fromEntries(passedOn.map((text) => [text, ['a']])),
    );
    await expect(escapedEach(followed)).resolves.toStrictEqual(
      Object.fromEntries(followed.map((text) => [text, []])),
    );
  });

  it('counts a list a load drops, or a `namespaces` prop or option holds as data', async () => {
    const route = "const route = { path: '/', meta: { namespaces: [a] } };\n";
    const listed = [
      'parla.load([a]);',
      'await parla.load([a]);',
      'void (parla.load([a]));',
      'useParla([a]);',
      'const route = { preload: async () => {\n  await parla.load([a]);\n} };',
      route,
      `${route}const router = createRouter({ routes: [route] });`,
      "const router = createRouter({ routes: [{ path: '/', meta: { namespaces: [a] } }] });",
      "router.addRoute({ path: '/', meta: { namespaces: [a] } });",
      'export const page = { namespaces: [a] };',
      'const page = <ParlaLoad namespaces={[a]}><p /></ParlaLoad>;',
      'const page = h(ParlaLoad, { namespaces: [a] }, { default: () => h(Page) });',
      'const { t } = useParla([a]);\nconst title = useMemo(() => t.a.title(), [t]);',
    ];
    const passedOn = [
      'const t = await parla.load([a]);\nshow(t);',
      'void parla.load([a]).then(show);',
      "const route = { path: '/', loader: () => parla.load([a]) };",
      'const route = { preload: async () => {\n  return await parla.load([a]);\n} };',
      "export const Route = createFileRoute('/')({ loader: () => parla.load([a]) });",
      'const route = { preload: () => parla.load([a]), component: (p) => p.data.a.title() };',
      'const route = { loader: () => parla.load([a]).then(show) };',
      'const route = { action: () => parla.load([a]) };',
      'const page = <Child list={[a]} />;',
      'const { t } = useParla([a]);\nuseMemo(() => 0, [show(t)]);',
      'const { t } = await createPage({ namespaces: [a] });\nt.a.title();',
      'const page = createPage(Page, { namespaces: [a] });',
      'const o = { namespaces: [a] };\nuseParla(o.namespaces);',
      'const o = { namespaces: [a] };\nconst { namespaces } = o;',
      'const o = { namespaces: [a] };\nconst p = o;\nconst page = useParla(p);',
      'const o = { namespaces: [a] };\nconst page = createPage({ ...o, path: "/" });',
      `${route}useParla(route.meta.namespaces);`,
      'const page = <Page options={{ namespaces: [a] }} />;',
    ];
    await expect(escapedEach(listed)).resolves.toStrictEqual(
      Object.fromEntries(listed.map((text) => [text, []])),
    );
    await expect(escapedEach(passedOn)).resolves.toStrictEqual(
      Object.fromEntries(passedOn.map((text) => [text, ['a']])),
    );
    const svelte = `<script lang="ts">\n${IMPORTS}</script>\n`;
    await expect(
      Promise.all([
        escapedIn('A.vue', `${VUE_SCRIPT}<template><ParlaLoad :namespaces="[a]" /></template>`),
        escapedIn('A.svelte', `${svelte}<ParlaLoad namespaces={ [a] }><p /></ParlaLoad>`),
        escapedIn('A.svelte', `${svelte}<Child list={[a]} />`),
      ]),
    ).resolves.toStrictEqual([[], [], ['a']]);
  });

  it('reads no key from a hook’s dependency array, which only compares', async () => {
    expect([
      await keys(
        'const { t } = useParla([a, b]);\nuseMemo(() => t.a.title() + t.b.hello(), [t.a, t.b]);',
      ),
      await keys('const { a: m } = await parla.load([a]);\nuseMemo(() => m.title(), [m]);'),
      await keys('const { t } = useParla([a]);\nuseMemo(() => t.a.title(), [t.a!, t.a.errors]);'),
    ]).toStrictEqual([['title', 'hello'], ['title'], ['title']]);
    const compares = [
      'useImperativeHandle(ref, () => ({}), [t]);',
      'React.useCallback(() => 0, [t]);',
    ].map((hook) => `const { t } = useParla([a]);\n${hook}`);
    const reads = [
      'useReducer((s) => s, [t]);',
      'useCustom(() => 0, [t]);',
      'useImperativeHandle(() => ({}), [t]);',
    ].map((hook) => `const { t } = useParla([a]);\n${hook}`);
    await expect(escapedEach([...compares, ...reads])).resolves.toStrictEqual({
      ...Object.fromEntries(compares.map((text) => [text, []])),
      ...Object.fromEntries(reads.map((text) => [text, ['a']])),
    });
  });

  it('tells apart a `t` per block of one function', async () => {
    const { usages } = await scanUsages({
      path: 'a.ts',
      text: `${IMPORTS}async function render(k) {
  if (k) {
    const t = await parla.load([a]);
    return t.a.title();
  }
  const t = await parla.load([b]);
  return t.b.hello();
}`,
    });
    expect(usages.map(({ namespace, key }) => `${namespace}:${key}`)).toStrictEqual([
      'a:title',
      'b:hello',
    ]);
  });

  it('reads JSX in a .js file, and every Vue directive', async () => {
    await expect(
      scanned('App.js', `${IMPORTS}const { t } = useParla([a]);\nconst p = <p>{t.a.inJs()}</p>;`),
    ).resolves.toStrictEqual({ keys: ['inJs'], escaped: [] });
    const template = `<template>
  <p v-tooltip="t.a.tip()" :title='t.a.single()' :class="{ 'is-on': t.a.on() }">{{ t.a.title() }}</p>
  <li v-for="s of t.a.steps" :key="s">{{ s }}</li>
</template>`;
    await expect(scanned('A.vue', `${VUE_SCRIPT}${template}`)).resolves.toStrictEqual({
      keys: ['tip', 'single', 'on', 'title', 'steps'],
      escaped: [],
    });
  });

  it('reads scripts in TSX or with a generic, and object literals in markup', async () => {
    const generic = VUE_SCRIPT.replace(
      'lang="ts"',
      'lang="ts" generic="T extends Record<string, number>"',
    );
    await expect(
      keysIn('A.vue', `${generic}<template>{{ t.a.title() }}</template>`),
    ).resolves.toStrictEqual(['title']);
    const tsx = VUE_SCRIPT.replace('lang="ts"', 'lang="tsx"').replace(
      '</script>',
      'const b = <b />;\n</script>',
    );
    await expect(
      keysIn('A.vue', `${tsx}<template>{{ t.a.title() }}</template>`),
    ).resolves.toStrictEqual(['title']);
    const svelte = VUE_SCRIPT.replace(' setup lang="ts"', '');
    await expect(
      scanned('A.svelte', `${svelte}<div style={{ a: 1, b: 2 }}>{t.a.title()}</div>{t.a.next()}`),
    ).resolves.toStrictEqual({ keys: ['title', 'next'], escaped: [] });
  });

  it('reads Vue’s handler statements, unquoted values, dynamic arguments and `.prop`', async () => {
    const template = `<template>
  <p @click="n = 1; t.a.go()" v-on:keyup="log(); t.a.up()" :title=t.a.bare() :[t.a.attr()]="1" .tip="t.a.prop()" />
  <Comp #[t.a.slot()]="{ x }" v-for="[k, v = t.a.pair()] in list" />
</template>`;
    await expect(scanned('A.vue', `${VUE_SCRIPT}${template}`)).resolves.toStrictEqual({
      keys: ['go', 'up', 'bare', 'attr', 'prop', 'slot', 'pair'],
      escaped: [],
    });
    // A default in a slot's or a loop's pattern runs code.
    const patterns = [
      '#default="{ x = t.a.d() }"',
      'v-slot="{ z = t.a.f() }"',
      'v-for="({ y = t.a.e() }) in list"',
    ].map((attribute) => `${VUE_SCRIPT}<template><Comp ${attribute} /></template>`);
    await expect(scannedEach('A.vue', patterns)).resolves.toStrictEqual({
      [patterns[0] ?? '']: { keys: ['d'], escaped: [] },
      [patterns[1] ?? '']: { keys: ['f'], escaped: [] },
      [patterns[2] ?? '']: { keys: ['e'], escaped: [] },
    });
  });

  it('reads Svelte’s keyed `each`, `await`, and spread props', async () => {
    const svelte = VUE_SCRIPT.replace(' setup lang="ts"', '');
    const markup = `{#each xs as x, i (t.a.key(x))}<p>{t.a.row()}</p>{/each}
{#each xs as { id, label }}{label}{/each}
{#await p then v}{t.a.done()}{:catch e}{t.a.failed()}{/await}
{#await p}…{/await}
{#each { length: 3 }}<i />{/each}
<Child {...props} title={t.a.title()} />`;
    await expect(scanned('A.svelte', `${svelte}${markup}`)).resolves.toStrictEqual({
      keys: ['key', 'row', 'done', 'failed', 'title'],
      escaped: [],
    });
    // A pattern runs code through a default or a computed key.
    await expect(
      scanned(
        'A.svelte',
        `${svelte}{#each xs as [k, v = t.a.d()]}{/each}{#each xs as { [t.a.k()]: v }}{/each}{#each xs as { label = t.a.x() }}{label}{/each}`,
      ),
    ).resolves.toStrictEqual({ keys: ['d', 'k', 'x'], escaped: [] });
    await expect(escapedIn('A.svelte', `${svelte}<Child {...t} />`)).resolves.toStrictEqual(['a']);
  });

  it('reads a cast in Svelte’s `each` list, and the operators past it', async () => {
    const svelte = VUE_SCRIPT.replace(' setup', '');
    const casts = [
      '{#each rows as any || t.a.x({ n: 1 }) as row (row.id)}{row}{/each}',
      '{#each t.a.x() as Row[] as row}{row}{/each}',
      '{#each rows as any || t.a.x()}<i />{/each}',
    ].map((markup) => `${svelte}${markup}`);
    await expect(scannedEach('A.svelte', casts)).resolves.toStrictEqual(
      allRead(casts, { keys: ['x'], escaped: [] }),
    );
  });

  it('reads Vue’s directives spaced around `=` or glued to a quote, past a kebab-case tag', async () => {
    const spaced = [
      ':aria-label = "t.a.x()"',
      ':title= "t.a.x()"',
      'v-if ="t.a.x()"',
      'class="a":title="t.a.x()"',
    ].map((attribute) => `${VUE_SCRIPT}<template><p ${attribute} /></template>`);
    await expect(scannedEach('A.vue', spaced)).resolves.toStrictEqual(
      allRead(spaced, { keys: ['x'], escaped: [] }),
    );
    const template = '<template><style-switcher>{{ t.a.x() }}</style-switcher></template>';
    await expect(
      keysIn('A.vue', `${VUE_SCRIPT}${template}<style>p { color: red }</style>`),
    ).resolves.toStrictEqual(['x']);
  });

  it('reads expressions on an Astro script’s or style’s opening tag', async () => {
    const astro = `---\n${IMPORTS}const t = await parla.load([a]);\n---\n`;
    const tags = `<script define:vars={{ x: t.a.x() }}>const y = {};</script><style define:vars={{ y: t.a.y() }}>p {}</style>`;
    await expect(scanned('A.astro', `${astro}${tags}`)).resolves.toStrictEqual({
      keys: ['x', 'y'],
      escaped: [],
    });
  });

  it('keeps whole what a file names where the parser gave up', async () => {
    await expect(
      scanned('A.vue', `${VUE_SCRIPT}<template><p @click="n = = 1; t.a.go()" /></template>`),
    ).resolves.toStrictEqual({ keys: [], escaped: ['a'] });
    await expect(
      escapedIn('A.ts', `${IMPORTS}const { t } = useParla([a]);\nt.a.title(;`),
    ).resolves.toStrictEqual(['a', 'b']);
    // Pug, and a kebab-case shorthand, which names a camelCase variable.
    const foreign = [
      '<template lang="pug">p= t.a.title()</template>',
      '<template lang=pug>p= t.a.title()</template>',
      '<template src="./a.html" />',
      '<template><Child :my-t /></template>',
    ].map((template) => `${VUE_SCRIPT}${template}`);
    await expect(scannedEach('A.vue', foreign)).resolves.toStrictEqual(
      allRead(foreign, { keys: [], escaped: ['a'] }),
    );
  });

  it('reads Vue’s same-name shorthand, and Astro’s frontmatter past a BOM', async () => {
    const shorthands = [':t', 'v-bind:t', ':t.prop', ':t.prop.camel'].map(
      (shorthand) => `${VUE_SCRIPT}<template><Child ${shorthand} /></template>`,
    );
    await expect(scannedEach('A.vue', shorthands)).resolves.toStrictEqual(
      allRead(shorthands, { keys: [], escaped: ['a'] }),
    );
    const svelte = `<script>\n${IMPORTS}const { t } = useParla([a]);\n</script>\n<Child bind:t />`;
    await expect(escapedIn('A.svelte', svelte)).resolves.toStrictEqual(['a']);
    const astro = `\uFEFF\n---\n${IMPORTS}const t = await parla.load([a]);\n---\n<p>{t.a.title()}</p>`;
    await expect(scanned('A.astro', astro)).resolves.toStrictEqual({
      keys: ['title'],
      escaped: [],
    });
  });
});

describe('a file nested too deeply', () => {
  const hook = `${IMPORTS}const { t } = useParla([a]);\n`;

  it('is unscanned before the parser runs out of stack', async () => {
    const scans = await Promise.all(
      [
        `${'function f(){'.repeat(3000)}${'}'.repeat(3000)}`,
        `${'f('.repeat(6000)}${')'.repeat(6000)}`,
        `x = \`\${${'['.repeat(3000)}${']'.repeat(3000)}}\`;`,
      ].map(async (deep) => scanUsages({ path: 'a.ts', text: `${hook}${deep}` })),
    );
    expect(scans.map((scan) => [scan.unscanned, [...scan.escaped]])).toStrictEqual(
      Array.from({ length: 3 }, () => [true, ['a', 'b']]),
    );
    // Brackets in strings and comments nest nothing.
    const flat = `${hook}t.a.title();\nconst s = '${'('.repeat(3000)}';\n// ${'['.repeat(3000)}`;
    const scan = await scanUsages({ path: 'a.ts', text: flat });
    expect(scan.unscanned).toBeUndefined();
  });

  it('reads no namespace as read once', async () => {
    const vue = "import { useParla } from '@parlajs/vue';\n";
    const reads = await Promise.all(
      [
        `${'('.repeat(5000)}1${')'.repeat(5000)}`,
        `() => { ${'function f(){'.repeat(3000)}${'}'.repeat(3000)} }`,
        Array.from({ length: 5000 }, () => "'x'").join(' + '),
      ].map(async (deep) => frozenReads('a.ts', `${vue}const x = ${deep};`)),
    );
    expect(reads).toStrictEqual([[], [], []]);
  });
});

describe(readsOf, () => {
  it('counts a key read through one of its members', () => {
    const used = {
      keys: new Set(['title.bind', 'a.b.call']),
      prefixes: new Set<string>(),
      escapes: [],
    };
    expect(['title', 'a', 'a.b', 'other', 'titl'].map(readsOf(used))).toStrictEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });
});

describe('usage', () => {
  beforeEach(fixture);

  it('reports keys no listed source reads, keeping a group read by a key chosen at run time', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p', 'b:bye']);
    const gone = result.diagnostics.find((d) => d.code === 'unused-key');
    expect(gone).toMatchObject({ locale: 'en', line: 1, file: path.join(dir, 'en/a.json') });
    expect(read('messages/en/a.js')).toContain('Gone');
  });

  it('counts every key of a namespace read where the scan cannot follow as read, and names a file', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    put('src/Hoisted.tsx', `${IMPORTS}const list = [a, b];\nuseParla(list);\n`);
    for (const file of ['src/Passed.tsx', 'src/Passed2.tsx']) {
      put(file, `${IMPORTS}const { t } = useParla([b]);\nshow(t);\n`);
    }
    put('src/page.mdx', "import { a } from '../parla/namespaces/a.js';\n\n<Title t={a} />\n");
    const { result } = await rebuild();
    // Neither warns: a source the scan cannot follow may read any key.
    expect(unused(result)).toStrictEqual([]);
    expect(unfollowed(result)).toStrictEqual([
      readByHoisted('a', '1 more file'),
      readByHoisted('b', '2 more files'),
    ]);
    // A build that reports nothing names none.
    expect(unfollowed(await build({ cwd: dir }))).toStrictEqual([]);
  });

  it('counts every key as read when a module path is built at run time', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    // Below `src/`, which holds the namespaces: any may be loaded.
    const files: Array<[string, string]> = [
      ['src/Lazy.ts', `import(\`./parla/namespaces/\${name}.js\`);`],
      ['src/lazy/Glob.ts', "import.meta.glob('../**/*.js');"],
      ['src/Alias.tsx', "import { a } from '#ns/a';\nconst { t } = useParla([a]);"],
      ['src/page.mdx', "export const all = import.meta.glob('../parla/namespaces/*.js');"],
    ];
    for (const [file, text] of files) {
      rmSync(path.join(dir, 'src/lazy'), { recursive: true, force: true });
      for (const other of ['src/Lazy.ts', 'src/Alias.tsx', 'src/page.mdx']) {
        rmSync(path.join(dir, other), { force: true });
      }
      put(file, text);
      // oxlint-disable-next-line no-await-in-loop -- one build per file, in turn, over one fixture
      const { result } = await rebuild();
      const where = result.diagnostics.find((d) => d.code === 'unfollowed-read')?.file;
      expect({ file, unused: unused(result), where }).toStrictEqual({
        file,
        unused: [],
        where: path.join(dir, file),
      });
    }
    // A folder that holds no namespace reports as before.
    rmSync(path.join(dir, 'src/page.mdx'));
    put('src/Pages.ts', `import(\`./pages/\${page}.tsx\`);`);
    const { result } = await rebuild();
    expect(unused(result)).toContain('a:gone');
  });

  it('reports a namespace no source names as unfollowed, not unused, beside a glob', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    put('src/App.tsx', `${IMPORTS}const { t } = useParla([a]);\nt.a.title();\n`);
    put('src/Glob.ts', "import.meta.glob('./parla/namespaces/*.js');");
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual([]);
    expect(unfollowed(result).map((d) => d.namespace)).toStrictEqual(['a', 'b']);
  });

  it('reports a namespace loaded the documented ways', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    put(
      'src/App.tsx',
      `${IMPORTS}const { t } = useParla([a]);\nuseMemo(() => t.a.title(), [t]);\n`,
    );
    put('src/route.ts', `${IMPORTS}await parla.load([a]);\n`);
    put(
      'src/Page.tsx',
      `${IMPORTS}<ParlaLoad namespaces={[a]} />;\nconst m = { namespaces: [a] };\n`,
    );
    const { result } = await rebuild();
    expect(unfollowed(result)).toStrictEqual([]);
    expect(unused(result)).toStrictEqual([
      'a:gone',
      'a:errors.x',
      'a:errors.y',
      'a:extra.p',
      'b:hello',
      'b:bye',
    ]);
  });

  it('reads a file nested too deeply to scan as one it cannot parse, and names it', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    const terms = Array.from({ length: 5000 }, () => "'x'").join(' + ');
    const imports = "import { a } from '../parla/namespaces/a.js';\n";
    put('src/Deep.ts', `${imports}const s = ${terms};\nconst { t } = useParla([a]);\n`);
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['b:bye']);
    const lines: Array<string> = [];
    const push = (line: string): void => {
      lines.push(line);
    };
    await runCommand(['check', '--unused'], { cwd: dir, log: push, error: push });
    expect(lines).toContain(
      'info    [unscanned-file] nested too deeply to scan, so what it names counts as read (src/Deep.ts)',
    );
    // A load of a list it cannot read may read any namespace.
    put('src/Deeper.ts', `const s = ${terms};\nconst { t } = useParla(page.namespaces);\n`);
    const deeper = await rebuild();
    expect(unused(deeper.result)).toStrictEqual([]);
  });

  it('reads files and folders whose names start with a dot', async () => {
    const bye = `${IMPORTS}const { t } = useParla([b]);\nt.b.bye();\n`;
    put('src/.vitepress/theme/.Bye.tsx', bye);
    put('src/.storybook/Gone.tsx', bye.replace('[b]', '[a]').replace('t.b.bye()', 't.a.gone()'));
    const p = bye.replace('[b]', '[a]').replace('t.b.bye()', 't.a.extra.p()');
    put('src/.storybook/P.spec.tsx', p);
    put('src/.git/P.tsx', p);
    for (const include of [['src/**'], ['src/**/*.tsx']]) {
      config({ include, exclude: ['src/skipped/**', 'src/**/*.spec.tsx'] });
      // oxlint-disable-next-line no-await-in-loop -- one build per config, over one fixture
      const { result } = await rebuild();
      expect(unused(result)).toStrictEqual(['a:extra.p']);
    }
  });

  it('reads dot entries past a brace, past a second dot folder, and past many wildcards', async () => {
    const bye = `${IMPORTS}const { t } = useParla([b]);\nt.b.bye();\n`;
    const gone = bye.replace('[b]', '[a]').replace('t.b.bye()', 't.a.gone()');
    put('src/.Bye.tsx', bye);
    put('src/.a/.b/two.tsx', gone);
    put('src/1/2/3/4/5/6/.Deep.tsx', gone.replace('t.a.gone()', 't.a.extra.p()'));
    const cases: Array<[Array<string>, Array<string>, Array<string>]> = [
      [['src/**/{*.ts,*.tsx}'], [], []],
      [['{src/**,other/**}/*.tsx'], [], []],
      [['src/**'], ['src/**/two.tsx'], ['a:gone']],
      [['src/*.tsx', 'src/.a/.b/*.tsx', 'src/*/*/*/*/*/*/*.tsx'], [], []],
    ];
    for (const [include, exclude, left] of cases) {
      config({ include, exclude: ['src/skipped/**', ...exclude] });
      // oxlint-disable-next-line no-await-in-loop -- one build per config, over one fixture
      const { result } = await rebuild();
      expect({ include, unused: unused(result) }).toStrictEqual({ include, unused: left });
    }
  });

  it('warns of an include that matches no file', async () => {
    const deep = 'src/*/*/*/*/*/*/*.tsx';
    const cases: Array<[Array<string>, Array<string>]> = [
      [
        ['src/**', 'sorc/**', deep],
        ['"sorc/**" matches no file', `"${deep}" matches no file`],
      ],
      [[], ['lists no glob, so no source is read']],
    ];
    for (const [include, messages] of cases) {
      config({ include });
      // oxlint-disable-next-line no-await-in-loop -- one build per config, over one fixture
      const { result } = await rebuild();
      expect(result.diagnostics.filter((d) => d.code === 'empty-include')).toStrictEqual(
        messages.map((message) => ({
          level: 'warning',
          code: 'empty-include',
          file: path.join(dir, 'parla.config.ts'),
          message: `usage.include${include.length > 0 ? "'s" : ''} ${message}`,
        })),
      );
    }
  });

  it('skips a binary file, which names nothing', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    put('src/logo.png', "\0PNG './parla/namespaces/b.js'");
    const { result } = await rebuild();
    expect(unused(result)).toContain('b:bye');
  });

  it('reads the hooks `callees` names, beside Parla’s', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], callees: ['useT'] });
    put('src/App.tsx', APP.replace('useParla', 'useT'));
    put('src/Bye.tsx', `${IMPORTS}const { t } = useParla([b]);\nt.b.bye();\n`);
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
  });

  it('excludes a folder by name, in the file system’s case, even below an include', async () => {
    const nocase = ['darwin', 'win32'].includes(process.platform);
    const skipped = nocase ? 'SRC/Skipped' : 'src/skipped';
    put('src/skipped/deep/Bye.tsx', `${IMPORTS}const { t } = useParla([b]);\nt.b.bye();\n`);
    for (const [include, exclude] of [
      [['src/**'], skipped],
      [['src/App.tsx', 'src/skipped/deep/**'], skipped],
      [['src/**'], `${skipped}/`],
    ]) {
      config({ include, exclude: [exclude] });
      // oxlint-disable-next-line no-await-in-loop -- one build per config, over one fixture
      const { result } = await rebuild();
      expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p', 'b:bye']);
    }
  });

  it('excludes `node_modules` and a glob led by `**` wherever an include reaches', async () => {
    const bye = `${IMPORTS}const { t } = useParla([a, b]);\nt.b.bye();\n`;
    config({ include: ['src/**', '../usage-test-shared/**'], exclude: ['**/*.spec.tsx'] });
    put('src/skipped/Other.tsx', APP);
    put('../usage-test-shared/Gone.tsx', bye.replace('t.b.bye()', 't.a.gone()'));
    put('../usage-test-shared/node_modules/x/Bye.tsx', bye);
    put('../usage-test-shared/Bye.spec.tsx', bye);
    put('src/Bye.spec.tsx', bye);
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:extra.p', 'b:bye']);
  });

  it('scans a file two includes list once', async () => {
    const root = dir.replaceAll(/[*?[\]{}()]/g, '[$&]');
    config({ include: ['src/*.tsx', path.join(root, 'src/*.tsx')] });
    put('src/Hoisted.tsx', `${IMPORTS}const list = [a];\nuseParla(list);\n`);
    const { result } = await rebuild();
    expect(unfollowed(result)).toStrictEqual([
      {
        ...readByHoisted('a', ''),
        message: 'read where the scan cannot follow, so every key counts as read',
      },
    ]);
  });

  it.skipIf(process.platform === 'win32')('skips a folder it cannot enter', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    put('src/locked/inner/Bye.tsx', `${IMPORTS}const { t } = useParla([b]);\nt.b.bye();\n`);
    const locked = path.join(dir, 'src/locked');
    chmodSync(locked, 0o444);
    try {
      const { result } = await rebuild();
      expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p', 'b:bye']);
    } finally {
      chmodSync(locked, 0o755);
    }
  });

  it('follows no symbolic link, so folders linked to each other end at once', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    const folders = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `src/linked/${n}`);
    for (const folder of folders) {
      mkdirSync(path.join(dir, folder), { recursive: true });
    }
    for (const from of folders) {
      for (const to of folders.filter((folder) => folder !== from)) {
        // A junction, Windows' link to a folder, takes no privilege.
        symlinkSync(path.join(dir, to), path.join(dir, from, path.basename(to)), 'junction');
      }
    }
    put('src/linked/1/Bye.tsx', `${IMPORTS}const { t } = useParla([b]);\nt.b.bye();\n`);
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
  });

  it('takes a usage field set to undefined as left out', async () => {
    config({ include: ['src/**'] });
    const file = path.join(dir, 'parla.config.ts');
    const text = readFileSync(file, 'utf8');
    put(
      'parla.config.ts',
      text.replace('"src/**"]', '"src/**"], exclude: undefined, callees: undefined'),
    );
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
  });

  it('recompiles nothing on a source edit, and reports what it reads', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    const first = await rebuild();
    expect(first.sources).toHaveLength(14);
    put('src/App.tsx', APP.replace('t.b.hello()', 't.b.hello() + t.b.bye()'));
    const { result, sources } = await rebuild();
    expect(sources).toStrictEqual([]);
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
  });

  it('reports unused keys only when asked, never in a build', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    expect(unused(await build({ cwd: dir }))).toStrictEqual([]);
    expect(unused(await build({ cwd: dir, write: false }))).toStrictEqual([]);
  });

  it('fails `parla check --strict --unused` on an unused key', async () => {
    config({ include: ['src/**'] });
    const lines: Array<string> = [];
    const run = await runCommand(['check', '--strict', '--unused'], {
      cwd: dir,
      log: (line) => {
        lines.push(line);
      },
      error: (line) => {
        lines.push(line);
      },
    });
    expect(run.code).toBe(1);
    expect(lines).toContain(
      'warning [unused-key] a › en › gone, extra.p: no source in usage reads it (en/a.json:1:21)',
    );
  });
});
