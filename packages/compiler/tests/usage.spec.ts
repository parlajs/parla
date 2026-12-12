import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { beforeEach, describe, expect, it } from 'vitest';

import { build } from '../src/build.ts';
import type { BuildResult } from '../src/build.ts';
import { runCommand } from '../src/command.ts';
import { scanUsages } from '../src/usage/scan.ts';
import { isUsed } from '../src/usage/used.ts';

import { FORMATS } from './fixture-config.ts';

const dir = fileURLToPath(new URL('../../../.tmp/usage-test', import.meta.url));
const format = path.join(dir, '../usage-test-format/counted.js');
// Outside the config's folder, so importing the config again keeps the same format object.
const COUNTED = `${FORMATS}export const counted = { name: 'counted', parse: (source) => { globalThis.parlaUsageTest.push(source); return icu.parse(source); } };\n`;
const parsed = globalThis as { parlaUsageTest?: Array<string> };

function put(file: string, content: unknown): void {
  const target = path.join(dir, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content));
}

const read = (file: string): string => readFileSync(path.join(dir, 'src/parla', file), 'utf8');
let lastBuild: BuildResult | undefined;
/** The chunk the last build's bundle gets: the pruned one, or the whole one in `outDir`. */
const cut = (file: string): string =>
  lastBuild?.pruned.get(path.join(dir, 'src/parla', file)) ?? read(file);

function config(usage: object): void {
  put(
    'parla.config.ts',
    `import { counted } from '${pathToFileURL(format).href}';
export default { formats: { counted }, locales: ['en', 'it'], namespaces: { a: { format: 'counted', path: '{locale}/a.json' }, b: { format: 'counted', path: '{locale}/b.json' } }, usage: ${JSON.stringify(usage)} };\n`,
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

const escaped = (text: string, callees?: ReadonlySet<string>): Array<string> => [
  ...scanUsages({ path: 'a.tsx', text: `${IMPORTS}${text}` }, callees).escaped.keys(),
];

/** The keys a file reads, called or not, and what it escapes. */
function scanned(file: string, text: string): { keys: Array<string>; escaped: Array<string> } {
  const scan = scanUsages({ path: file, text });
  return {
    keys: [...new Set(scan.usages.filter(({ key }) => key).map(({ key }) => key))],
    escaped: [...scan.escaped.keys()],
  };
}

const VUE_SCRIPT = `<script setup lang="ts">
import { a } from './parla/namespaces/a.js';
const { t } = useParla([a]);
</script>
`;

/** The folders a file's loaders may reach, as written. */
const reaches = (text: string): ReadonlyArray<string> =>
  scanUsages({ path: 'a.ts', text: `${IMPORTS}${text}` }).reaches.map(({ folder }) => folder);

/** Each text's reached folders, by text, so a failure names it. */
const reachesEach = (
  pairs: Array<[string, Array<string>]>,
): Record<string, ReadonlyArray<string>> =>
  Object.fromEntries(pairs.map(([text]) => [text, reaches(text)]));

/** Each text's escaped namespaces, by text, so a failure names it. */
const escapedEach = (texts: Array<string>): Record<string, Array<string>> =>
  Object.fromEntries(texts.map((text) => [text, escaped(text)]));

const unused = ({ diagnostics }: BuildResult): Array<string> =>
  diagnostics.filter((d) => d.code === 'unused-key').map((d) => `${d.namespace}:${d.key}`);

/** A build, and the messages it compiled. */
async function rebuild(usage = true): Promise<{ result: BuildResult; sources: Array<string> }> {
  parsed.parlaUsageTest = [];
  const result = await build({ cwd: dir, usage });
  lastBuild = result;
  return { result, sources: parsed.parlaUsageTest };
}

function fixture(): void {
  rmSync(dir, { recursive: true, force: true });
  rmSync(path.dirname(format), { recursive: true, force: true });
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

  it('finds calls, groups read by a key chosen at run time, and namespaces passed on', () => {
    const { usages } = scanUsages({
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

  it('finds namespaces read where it cannot follow', () => {
    expect(escaped('const { t } = useParla([a]);\nt.a.title();')).toStrictEqual([]);
    expect(escaped('const list = [a];\nuseParla(list);')).toStrictEqual(['a']);
    expect(escaped('const { t } = useParla([a, b]);\nshow(t);')).toStrictEqual(['a', 'b']);
    expect(escaped('const parla = useParla([a]);\nshow(parla.t);')).toStrictEqual(['a']);
    expect(escaped('const parla = useParla([a]);\nparla.t.a.title();')).toStrictEqual([]);
    expect(escaped('const parla = useParla([a]);\nshow(parla, parla.ready);')).toStrictEqual(['a']);
    expect(
      escaped('let later;\n(0, useParla)([a]);\nuseParla();\nconst { t } = useParla([b, , b]);'),
    ).toStrictEqual(['a', 'b']);
    expect(escaped('const { t } = useT([a]);\nt.a.title();')).toStrictEqual(['a']);
    expect(escaped('const { t } = useT([a]);\nt.a.title();', new Set(['useT']))).toStrictEqual([]);
    expect(escaped("import * as all from './parla/namespaces/c.js';")).toStrictEqual(['c']);
    expect(escaped("export { c } from './parla/namespaces/c';")).toStrictEqual(['c']);
    expect(escaped("await import('./parla/namespaces/c.js');")).toStrictEqual(['c']);
    expect(escaped("export * from './parla/namespaces/c.js';")).toStrictEqual(['c']);
    expect(escaped("require('./parla/namespaces/c');")).toStrictEqual(['c']);
    expect(escaped("import { c } from '#ns/c';\nconst { t } = useParla([c]);")).toStrictEqual([]);
    expect(reaches("import { c } from '#ns/c';\nconst { t } = useParla([c]);")).toStrictEqual(['']);
    expect(escaped('const { t } = useParla([a]);\n<p><t.a.title /></p>;')).toStrictEqual(['a']);
    expect(escaped('namespace N {\n  const { t } = useParla([a]);\n  show(t);\n}')).toStrictEqual([
      'a',
    ]);
    expect(escaped('const { t } = useParla([a]);\nt!.a.title();')).toStrictEqual([]);
  });

  it('finds the folders a module path built at run time may load from', () => {
    const pairs: Array<[string, Array<string>]> = [
      [`await import(\`./parla/namespaces/\${name}.js\`);`, ['./parla/namespaces/']],
      ["require('./parla/namespaces/check' + name);", ['./parla/namespaces/']],
      ["import.meta.glob(['../parla/**/*.js', '!../parla/x.js']);", ['../parla/']],
      ["import.meta.glob('/src/parla/namespaces/*.js');", ['/src/parla/namespaces/']],
      [
        String.raw`require.context('../parla/namespaces', false, /\.js$/);`,
        ['../parla/namespaces/'],
      ],
      ["import.meta.webpackContext('./parla');", ['./parla/']],
      [`import(\`\${NS}/\${name}.js\`);`, ['']],
      ["import(path.join(root, 'parla/namespaces', name));", ['']],
      ["import('#ns/checkout');", ['']],
      ["import('./pages/Home.tsx');", []],
    ];
    expect(reachesEach(pairs)).toStrictEqual(Object.fromEntries(pairs));
  });

  it('follows a name declared below its use, and Svelte’s `$derived`', () => {
    const hoisted = `${IMPORTS}export async function title() {
  const t = await ready;
  return t.a.title();
}
const ready = parla.load([a]);`;
    expect(scanned('a.ts', hoisted)).toStrictEqual({ keys: ['title'], escaped: [] });
    const derived = `<script>\n${IMPORTS}const t = $derived(await parla.load([a]));\nconst u = $derived(parla.loaded([b]));\n</script>\n{t.a.title()}{u.b.hello()}`;
    expect(scanned('A.svelte', derived)).toStrictEqual({ keys: ['title', 'hello'], escaped: [] });
  });

  it('finds a load whose result goes where it cannot follow', () => {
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
      'const t = await parla.load([a, common]);\nt.a.title();',
      'const t = await parla.load([a, ...more]);\nt.a.title();',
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
    ];
    expect(escapedEach(passedOn)).toStrictEqual(
      Object.fromEntries(passedOn.map((text) => [text, ['a']])),
    );
    expect(escapedEach(followed)).toStrictEqual(
      Object.fromEntries(followed.map((text) => [text, []])),
    );
  });

  it('tells apart a `t` per block of one function', () => {
    const { usages } = scanUsages({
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

  it('reads JSX in a .js file, and every Vue directive', () => {
    expect(
      scanned('App.js', `${IMPORTS}const { t } = useParla([a]);\nconst p = <p>{t.a.inJs()}</p>;`),
    ).toStrictEqual({ keys: ['inJs'], escaped: [] });
    const template = `<template>
  <p v-tooltip="t.a.tip()" :title='t.a.single()' :class="{ 'is-on': t.a.on() }">{{ t.a.title() }}</p>
  <li v-for="s of t.a.steps" :key="s">{{ s }}</li>
</template>`;
    expect(scanned('A.vue', `${VUE_SCRIPT}${template}`)).toStrictEqual({
      keys: ['tip', 'single', 'on', 'title', 'steps'],
      escaped: [],
    });
  });

  it('reads scripts in TSX or with a generic, and object literals in markup', () => {
    const generic = VUE_SCRIPT.replace(
      'lang="ts"',
      'lang="ts" generic="T extends Record<string, number>"',
    );
    expect(scanned('A.vue', `${generic}<template>{{ t.a.title() }}</template>`).keys).toStrictEqual(
      ['title'],
    );
    const tsx = VUE_SCRIPT.replace('lang="ts"', 'lang="tsx"').replace(
      '</script>',
      'const b = <b />;\n</script>',
    );
    expect(scanned('A.vue', `${tsx}<template>{{ t.a.title() }}</template>`).keys).toStrictEqual([
      'title',
    ]);
    const svelte = VUE_SCRIPT.replace(' setup lang="ts"', '');
    expect(
      scanned('A.svelte', `${svelte}<div style={{ a: 1, b: 2 }}>{t.a.title()}</div>{t.a.next()}`),
    ).toStrictEqual({ keys: ['title', 'next'], escaped: [] });
  });

  it('reads Vue’s handler statements, unquoted values, dynamic arguments and `.prop`', () => {
    const template = `<template>
  <p @click="n = 1; t.a.go()" v-on:keyup="log(); t.a.up()" :title=t.a.bare() :[t.a.attr()]="1" .tip="t.a.prop()" />
  <Comp #[t.a.slot()]="{ x }" />
</template>`;
    expect(scanned('A.vue', `${VUE_SCRIPT}${template}`)).toStrictEqual({
      keys: ['go', 'up', 'bare', 'attr', 'prop', 'slot'],
      escaped: [],
    });
  });

  it('reads Svelte’s keyed `each`, `await`, and spread props', () => {
    const svelte = VUE_SCRIPT.replace(' setup lang="ts"', '');
    const markup = `{#each xs as x, i (t.a.key(x))}<p>{t.a.row()}</p>{/each}
{#each xs as { id, label }}{label}{/each}
{#await p then v}{t.a.done()}{:catch e}{t.a.failed()}{/await}
{#await p}…{/await}
{#each { length: 3 }}<i />{/each}
<Child {...props} title={t.a.title()} />`;
    expect(scanned('A.svelte', `${svelte}${markup}`)).toStrictEqual({
      keys: ['key', 'row', 'done', 'failed', 'title'],
      escaped: [],
    });
    // A default in a pattern runs code, which `{ label = … }` alone cannot hold.
    expect(
      scanned('A.svelte', `${svelte}{#each xs as { label = t.a.x() }}{label}{/each}`).escaped,
    ).toStrictEqual(['a']);
    expect(scanned('A.svelte', `${svelte}<Child {...t} />`).escaped).toStrictEqual(['a']);
  });

  it('keeps whole what a file names where the parser gave up', () => {
    expect(
      scanned('A.vue', `${VUE_SCRIPT}<template><p @click="n = = 1; t.a.go()" /></template>`),
    ).toStrictEqual({ keys: [], escaped: ['a'] });
    // Each at the parser's first error, once however often the file names it.
    const ts = `${IMPORTS}const { t } = useParla([a]);\nt.a.title(;\nconst again = '../parla/namespaces/a.js';`;
    const at = ts.indexOf('(;') + 1;
    expect([...scanUsages({ path: 'A.ts', text: ts }).escaped]).toStrictEqual([
      ['a', at],
      ['b', at],
    ]);
    const vue = `${VUE_SCRIPT.replace('</script>', 'import(name);\n</script>')}<template><p :title="t.a.x(" /></template>`;
    expect(scanUsages({ path: 'A.vue', text: vue }).reaches).toContainEqual({
      folder: '',
      at: vue.indexOf('t.a.x('),
    });
    // Pug, and a kebab-case shorthand, which names a camelCase variable.
    for (const template of ['<template lang="pug">p= t.a.title()</template>', '<Child :my-t />']) {
      expect(scanned('A.vue', `${VUE_SCRIPT}${template}`).escaped).toStrictEqual(['a']);
    }
  });

  it('reads Vue’s same-name shorthand, and Astro’s frontmatter past a BOM', () => {
    for (const shorthand of [':t', 'v-bind:t']) {
      const template = `<template><Child ${shorthand} /></template>`;
      expect(scanned('A.vue', `${VUE_SCRIPT}${template}`).escaped).toStrictEqual(['a']);
    }
    const astro = `\uFEFF\n---\n${IMPORTS}const t = await parla.load([a]);\n---\n<p>{t.a.title()}</p>`;
    expect(scanned('A.astro', astro)).toStrictEqual({ keys: ['title'], escaped: [] });
  });
});

describe(isUsed, () => {
  it('counts a key read through one of its members', () => {
    const used = {
      keys: new Set(['title.bind', 'a.b.call']),
      prefixes: new Set<string>(),
      escapes: [],
    };
    expect(['title', 'a', 'a.b', 'other', 'titl'].map((key) => isUsed(used, key))).toStrictEqual([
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

  it('leaves them out of `pruned`, and keeps them in `outDir` and the types', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    const { result } = await rebuild();
    expect(result.diagnostics.find((d) => d.code === 'unused-key')?.message).toBe(
      'no source in usage reads it, so the build leaves it out',
    );
    for (const locale of ['en', 'it']) {
      const chunk = result.pruned.get(path.join(dir, `src/parla/messages/${locale}/a.js`)) ?? '';
      expect(chunk).toContain(`Title ${locale}`);
      expect(chunk).toContain('X ');
      expect(chunk).not.toContain('Gone');
      // Its number format's options, a constant, go with it.
      expect(chunk).not.toContain('EUR');
      expect(chunk).not.toContain('extra');
      expect(read(`messages/${locale}/a.js`)).toContain('Gone');
    }
    expect(cut('messages/en/b.js')).not.toContain('Bye');
    expect(read('namespaces/a.d.ts')).toContain('gone');
    expect(readdirSync(path.join(dir, 'src/parla'))).toStrictEqual([
      'catalog.d.ts',
      'catalog.js',
      'messages',
      'namespaces',
    ]);
  });

  it('prunes only from a build that scans', async () => {
    config({ include: ['src/**'], prune: true });
    const { result } = await rebuild(false);
    expect(unused(result)).toStrictEqual([]);
    expect(result.pruned.size).toBe(0);
  });

  it('refuses to prune in a package with an entry point, unless every reader is listed', async () => {
    const refused =
      'usage.prune: this package has an entry point, so a package importing it may call keys include does not list: set usage.allReaders to true if none does';
    config({ include: ['src/**'], prune: true });
    put('package.json', '{ "type": "module", "exports": "./src/parla/catalog.js" }');
    await expect(rebuild()).rejects.toThrow(refused);
    // A workspace library is private, and its siblings still import it.
    put('package.json', '{ "type": "module", "main": "main.js", "private": true }');
    await expect(rebuild()).rejects.toThrow(refused);
    config({ include: ['src/**'], prune: true, allReaders: true });
    await expect(rebuild()).resolves.toBeDefined();

    // A config below its package's root.
    config({ include: ['src/**'], prune: true });
    put('package.json', '{ "type": "module", "exports": "./index.js" }');
    put('app/parla.config.ts', readFileSync(path.join(dir, 'parla.config.ts'), 'utf8'));
    await expect(build({ cwd: path.join(dir, 'app'), usage: true })).rejects.toThrow(refused);
  });

  it('keeps whole a namespace read where the scan cannot follow, and says where', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    put('src/Hoisted.tsx', `${IMPORTS}const list = [b];\nuseParla(list);\n`);
    put('src/Passed.tsx', `${IMPORTS}const { t } = useParla([b]);\nshow(t);\n`);
    put('src/page.mdx', "import { a } from '../parla/namespaces/a.js';\n\n<Title t={a} />\n");
    const { result } = await rebuild();
    // Neither warns: a source the scan cannot follow may read any key.
    expect(unused(result)).toStrictEqual([]);
    expect(cut('messages/en/a.js')).toContain('Gone');
    expect(cut('messages/en/b.js')).toContain('Bye');
    expect(result.diagnostics.filter((d) => d.code === 'unfollowed-read')).toStrictEqual([
      {
        level: 'info',
        code: 'unfollowed-read',
        namespace: 'a',
        file: path.join(dir, 'src/page.mdx'),
        line: 1,
        column: 40,
        message:
          'read where the scan cannot follow, so no key counts as unused and the build keeps every one',
      },
      {
        level: 'info',
        code: 'unfollowed-read',
        namespace: 'b',
        file: path.join(dir, 'src/Hoisted.tsx'),
        line: 3,
        column: 15,
        message:
          'read where the scan cannot follow, and in 1 more file, so no key counts as unused and the build keeps every one',
      },
    ]);
  });

  it('says where without prune, counting the other files, and nothing for a namespace none names', async () => {
    config({ include: ['src/Passed*.tsx'] });
    for (const n of [1, 2, 3]) {
      put(`src/Passed${n}.tsx`, `${IMPORTS}const { t } = useParla([b]);\nshow(t);\n`);
    }
    const { result } = await rebuild();
    expect(result.diagnostics.filter((d) => d.code === 'unfollowed-read')).toMatchObject([
      {
        namespace: 'b',
        file: path.join(dir, 'src/Passed1.tsx'),
        message:
          'read where the scan cannot follow, and in 2 more files, so no key counts as unused',
      },
    ]);
    expect(unused(result)).toStrictEqual([
      'a:title',
      'a:gone',
      'a:errors.x',
      'a:errors.y',
      'a:extra.p',
    ]);
  });

  it('keeps every namespace whole when a module path is built at run time', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    // Below `src/`, which holds the namespaces: none may be left out.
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
      const kept = cut('messages/en/a.js').includes('Gone') && unused(result).length === 0;
      const where = result.diagnostics.find((d) => d.code === 'unfollowed-read')?.file;
      expect({ file, kept, where }).toStrictEqual({
        file,
        kept: true,
        where: path.join(dir, file),
      });
    }
    // A folder that holds no namespace prunes as before.
    rmSync(path.join(dir, 'src/page.mdx'));
    put('src/Pages.ts', `import(\`./pages/\${page}.tsx\`);`);
    await rebuild();
    expect(cut('messages/en/a.js')).not.toContain('Gone');
  });

  it('skips a binary file, which names nothing', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    put('src/logo.png', "\0PNG './parla/namespaces/b.js'");
    await rebuild();
    expect(cut('messages/en/b.js')).not.toContain('Bye');
  });

  it('reads the hooks `callees` names, beside Parla’s', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], callees: ['useT'], prune: true });
    put('src/App.tsx', APP.replace('useParla', 'useT'));
    put('src/Bye.tsx', `${IMPORTS}const { t } = useParla([b]);\nt.b.bye();\n`);
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
    expect(cut('messages/en/a.js')).not.toContain('Gone');
  });

  it('takes a usage field set to undefined as left out', async () => {
    config({ include: ['src/**'] });
    const file = path.join(dir, 'parla.config.ts');
    const text = readFileSync(file, 'utf8');
    put(
      'parla.config.ts',
      text.replace(
        '"src/**"]',
        '"src/**"], exclude: undefined, callees: undefined, prune: undefined, allReaders: undefined',
      ),
    );
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
  });

  it('recompiles on a source edit only the namespaces whose kept keys it changes', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    const first = await rebuild();
    expect(first.sources).toHaveLength(14);
    put('src/App.tsx', APP.replace('t.b.hello()', 't.b.hello() + t.b.bye()'));
    const { result, sources } = await rebuild();
    expect(sources).toStrictEqual(['Hello en', 'Bye en', 'Hello it', 'Bye it']);
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
    expect(cut('messages/en/b.js')).toContain('Bye');
    put('src/App.tsx', APP.replace('t.b.hello()', 't.b.hello() + t.b.bye() + t.a.title()'));
    const last = await rebuild();
    expect(last.sources).toStrictEqual([]);
  });

  it('fails `parla check --strict` on an unused key', async () => {
    config({ include: ['src/**'] });
    const lines: Array<string> = [];
    const run = await runCommand(['check', '--strict'], {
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

describe('parla build --prune', () => {
  beforeEach(fixture);

  const errors: Array<string> = [];
  /** Runs `parla <args>` and its first build: the exit code. */
  const parla = async (...args: Array<string>): Promise<number> => {
    errors.length = 0;
    const run = await runCommand(args, {
      cwd: dir,
      log: () => {
        // the summary
      },
      error: (line) => {
        errors.push(line);
      },
    });
    run.close();
    return run.code;
  };

  it('leaves `outDir` whole without it', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    await expect(parla('build')).resolves.toBe(0);
    expect(read('messages/en/a.js')).toContain('Gone');
    expect(read('messages/en/b.js')).toContain('Bye');
  });

  it('prunes the chunks in `outDir` in place, and not the types', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    await expect(parla('build', '--prune')).resolves.toBe(0);
    for (const locale of ['en', 'it']) {
      expect(read(`messages/${locale}/a.js`)).toContain(`Title ${locale}`);
      expect(read(`messages/${locale}/a.js`)).not.toContain('Gone');
    }
    expect(read('messages/en/b.js')).not.toContain('Bye');
    expect(read('namespaces/a.d.ts')).toContain('gone');
  });

  it('is undone by the next build without it, in the same process or a watcher', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    await parla('build', '--prune');
    // Nothing recompiles: the build reuses the whole chunks it kept.
    const { result, sources } = await rebuild();
    expect(sources).toStrictEqual([]);
    expect(result.written).toContain(path.join(dir, 'src/parla/messages/en/a.js'));
    expect(read('messages/en/a.js')).toContain('Gone');

    await parla('build', '--prune');
    await parla('build', '--watch');
    expect(read('messages/en/a.js')).toContain('Gone');
  });

  it('needs `usage.prune`, and works only with build, without --watch', async () => {
    config({ include: ['src/**'] });
    await expect(parla('build', '--prune')).resolves.toBe(1);
    expect(errors).toStrictEqual(['parla: --prune needs usage.prune in the config']);
    expect(existsSync(path.join(dir, 'src/parla'))).toBe(false);
    for (const args of [
      ['check', '--prune'],
      ['build', '--watch', '--prune'],
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- one run at a time, each reading `errors`
      await expect(parla(...args)).resolves.toBe(1);
      expect(errors).toStrictEqual(['parla: --prune works only with build, without --watch']);
    }
  });
});
