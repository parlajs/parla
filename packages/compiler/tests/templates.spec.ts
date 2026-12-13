import { describe, expect, it } from 'vitest';

import { countsUtf16, importPeer } from '../src/usage/parsers/peer.ts';
import { scanUsages } from '../src/usage/scan.ts';

const IMPORTS = "import { a } from './parla/namespaces/a.js';\n";
const VUE = `<script setup lang="ts">\n${IMPORTS}const { t } = useParla([a]);\n</script>\n`;
const SVELTE = `<script lang="ts">\n${IMPORTS}const { t } = useParla([a]);\n</script>\n`;
const ASTRO = `---\n${IMPORTS}const t = await parla.load([a]);\n---\n`;

/** Each file's keys and escaped namespaces, by its text, so a failure names it. */
const scanEach = async (
  path: string,
  texts: ReadonlyArray<string>,
): Promise<Record<string, { keys: Array<string>; escaped: Array<string> }>> =>
  Object.fromEntries(
    await Promise.all(
      texts.map(async (text) => {
        const scan = await scanUsages({ path, text });
        const keys = [...new Set(scan.usages.map(({ key }) => key))];
        const found = { keys, escaped: [...scan.escaped] };
        return [text, found] as const;
      }),
    ),
  );

/** `scanEach`'s result when every text reads `x` alone. */
const readsX = (texts: ReadonlyArray<string>): Record<string, unknown> =>
  Object.fromEntries(texts.map((text) => [text, { keys: ['x'], escaped: [] }]));

describe('template blocks', () => {
  it('opens no block at a tag in a quote or an expression', async () => {
    const vue = [
      `<template><input placeholder="<style>" /><p>{{ t.a.x() }}</p></template>\n${VUE}<style scoped>p {}</style>`,
      `<template><p>{{ '<style>' }}</p><p>{{ t.a.x() }}</p></template>\n${VUE}<style scoped>p {}</style>`,
      `<template><p>{{ '<!--' }}</p><p>{{ t.a.x() }}</p><!-- note --></template>\n${VUE}`,
    ];
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(readsX(vue));
    const svelte = [
      `${SVELTE}<code>{'<style>'}</code><p>{t.a.x()}</p><style>p {}</style>`,
      `${SVELTE}<code>{'<!--'}</code><p>{t.a.x()}</p><!-- note -->`,
      `${SVELTE}<p title="<style>">{t.a.x()}</p><style>p {}</style>`,
    ];
    await expect(scanEach('A.svelte', svelte)).resolves.toStrictEqual(readsX(svelte));
    const astro = [
      `${ASTRO}<style set:html={css} /><p>{t.a.x()}</p><style>p {}</style>`,
      `${ASTRO}<p title="<style>">{t.a.x()}</p><style>p {}</style>`,
      `${ASTRO}<p>{'<script>'}</p><p>{t.a.x()}</p><script>const y = 1;</script>`,
    ];
    await expect(scanEach('A.astro', astro)).resolves.toStrictEqual(readsX(astro));
  });

  it('reads only top-level blocks in Vue, and a script whose text its opening tag holds', async () => {
    const vue = [
      `${VUE}<template><div><script>{</script><p>{{ t.a.x() }}</p></div></template>`,
      `${VUE}<template><template v-if="ok"><i /></template><p>{{ t.a.x() }}</p></template><style>p {}</style>`,
    ];
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(readsX(vue));
    const astro = [
      `${ASTRO}<p>{t.a.x()}</p><script data-x={"if (ok) { go(); }"}>if (ok) { go(); }</script>`,
    ];
    await expect(scanEach('A.astro', astro)).resolves.toStrictEqual(readsX(astro));
  });

  it('reads Vue’s `v-bind()` in a style', async () => {
    const style = `<style scoped>.l::after { content: v-bind('t.a.x()'); }\n.m { color: v-bind( "t.a.y()" ); }</style>`;
    const vue = `${VUE}<template><p class="l" /></template>${style}`;
    await expect(scanEach('A.vue', [vue])).resolves.toStrictEqual({
      [vue]: { keys: ['x', 'y'], escaped: [] },
    });
    // Vue matches `v-bind(` anywhere, past a word character too.
    const glued = [
      `${VUE}<style>.l { width: 2v-bind('t.a.x()'); }</style>`,
      `${VUE}<style>.l { width: _v-bind('t.a.x()'); }</style>`,
    ];
    await expect(scanEach('A.vue', glued)).resolves.toStrictEqual(readsX(glued));
    const broken = `${VUE}<style>.l { color: v-bind('t.a.(') }</style>`;
    await expect(scanEach('A.vue', [broken])).resolves.toMatchObject({
      [broken]: { escaped: ['a'] },
    });
  });

  it('reads Astro’s frontmatter fenced by `---` and trailing blanks', async () => {
    const astro = [' ', '\t ', ' \r'].map(
      (blank) =>
        `---${blank}\n${IMPORTS}const t = await parla.load([a]);\n---${blank}\n<p>{t.a.x()}</p>`,
    );
    await expect(scanEach('A.astro', astro)).resolves.toStrictEqual(readsX(astro));
  });

  it('reads Astro’s frontmatter as Astro’s compiler fences it, and keeps whole one that does not parse', async () => {
    const body = `${IMPORTS}const t = await parla.load([a]);`;
    const fenced = [
      `---\n${body}\n  ---\n<p>{t.a.x()}</p>`,
      `---\n${body}\n\t---\n<p>{t.a.x()}</p>`,
      `---${body}\n---\n<p>{t.a.x()}</p>`,
      `---js\n${body}\n---\n<p>{t.a.x()}</p>`,
      `---\n${body} ---\n<p>{t.a.x()}</p>`,
    ];
    await expect(scanEach('A.astro', fenced)).resolves.toStrictEqual(readsX(fenced));
    const broken = `---\n${body}\nimport x\n---\n<p>{t.a.x()}</p>`;
    await expect(scanEach('A.astro', [broken])).resolves.toStrictEqual({
      [broken]: { keys: [], escaped: ['a'] },
    });
  });

  it('reads typed Svelte heads, Astro comments and Vue classes without keeping a namespace whole', async () => {
    const svelte = [
      `${SVELTE}{#snippet row(item: Item)}<p>{t.a.x()}</p>{/snippet}`,
      `${SVELTE}{#snippet row({ id }: Item, n: number = t.a.x())}{id}{/snippet}`,
      `${SVELTE}{#each xs as x}{@const y: string = t.a.x()}{y}{/each}`,
    ];
    await expect(scanEach('A.svelte', svelte)).resolves.toStrictEqual(readsX(svelte));
    const astro = [`${ASTRO}<p>{/* note */}{t.a.x()}{// note\n}</p>`];
    await expect(scanEach('A.astro', astro)).resolves.toStrictEqual(readsX(astro));
    const vue = [
      `${VUE}<template><div class="@[400px]:grid">{{ t.a.x() }}</div></template>`,
      `${VUE}<template><p title="a :t b" :class="t.a.x()" /></template>`,
    ];
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(readsX(vue));
  });

  it('reads a Vue directive after a value or a text that ends in `=`', async () => {
    const vue = [
      '<a href="./search?q=" :title="t.a.x()" :aria-label="t.a.x()"></a>',
      '<a href="#q=" :title="t.a.x()"></a>',
      '<input placeholder="@user=" :title="t.a.x()">',
      '<p title="v-if=" :title="t.a.x()" />',
      '<p class=".a=" :title="t.a.x()" />',
      '<p>Write :foo="</p><p :title="t.a.x()" />',
    ].map((markup) => `${VUE}<template>${markup}</template>`);
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(readsX(vue));
  });

  it('reads a textarea’s, and Vue’s title’s, expressions, and no block in them', async () => {
    const vue = [
      `${VUE}<template><textarea><!-- {{ t.a.x() }} --></textarea></template>`,
      `${VUE}<template><textarea></template></textarea><div>{{ t.a.x() }}</div></template>`,
      `${VUE}<template><title><!-- {{ t.a.x() }} --></title></template>`,
    ];
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(readsX(vue));
    const svelte = [
      `${SVELTE}<textarea><style>{t.a.x()}</style></textarea>`,
      `${SVELTE}<textarea>{'</textarea>'}<!--</textarea><p>{t.a.x()}</p>`,
    ];
    await expect(scanEach('A.svelte', svelte)).resolves.toStrictEqual(readsX(svelte));
  });

  it('closes Vue’s `<!-->` and `<!--->`, which Svelte reads as opening a comment', async () => {
    const vue = [
      `${VUE}<template><!--><p>{{ t.a.x() }}</p></template>`,
      `${VUE}<template><!---><p>{{ t.a.x() }}</p></template>`,
    ];
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(readsX(vue));
    const svelte = `${SVELTE}<!--><p>{t.a.y()}</p>--><p>{t.a.x()}</p>`;
    await expect(scanEach('A.svelte', [svelte])).resolves.toStrictEqual(readsX([svelte]));
  });

  it('opens no Astro expression in a quoted value or an `is:raw` body', async () => {
    const astro = [
      `${ASTRO}<a title="{">{t.a.x()}</a><b title="}">x</b>`,
      `${ASTRO}<code is:raw>{</code><p>{t.a.x()}</p>`,
      `${ASTRO}<code is:raw>{t.a.y()}</code><p>{t.a.x()}</p>`,
    ];
    await expect(scanEach('A.astro', astro)).resolves.toStrictEqual(readsX(astro));
  });

  it('keeps whole a Svelte file whose tag or block never closes, which Svelte does not compile', async () => {
    const unclosed = [
      `${SVELTE}<p>{t.a.x()}</p><img src="x"`,
      `${SVELTE}<p>{t.a.x()}</p><style>p {}`,
      `${SVELTE}<p>{t.a.x()}</p><!-- note`,
    ];
    await expect(scanEach('A.svelte', unclosed)).resolves.toStrictEqual(
      Object.fromEntries(unclosed.map((text) => [text, { keys: [], escaped: ['a'] }])),
    );
    const svelte = [`${SVELTE}<p title="{'<style>'}">{t.a.x()}</p><style>p {}</style>`];
    await expect(scanEach('A.svelte', svelte)).resolves.toStrictEqual(readsX(svelte));
    const vue = [
      `${VUE}<template><p class="l" /></template><style>.l { color: v-bind(t.a.x); }</style>`,
    ];
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(readsX(vue));
    // Vue reports an unclosed mustache, which takes the rest of the template.
    const mustache = `${VUE}<template><p>{{ a</p><p :title="t.a.x()" /></template>`;
    await expect(scanEach('A.vue', [mustache])).resolves.toStrictEqual({
      [mustache]: { keys: [], escaped: ['a'] },
    });
    // A head that does not parse keeps the namespace whole.
    const head = `${SVELTE}{#snippet row(item = )}{t.a.x()}{/snippet}`;
    await expect(scanEach('A.svelte', [head])).resolves.toMatchObject({
      [head]: { escaped: ['a'] },
    });
  });
});

const script = (lang: string): string => `<script${lang}>\n${IMPORTS}</script>\n`;

describe('template loads', () => {
  it('keeps whole what a load or a hook in a template expression reads, but in a handler', async () => {
    const svelte = [
      '{#await parla.load([a]) then t}<h1>{t.a.title()}</h1>{/await}',
      '{#await parla.load([a])}…{:then t}<h1>{t.a.title()}</h1>{/await}',
      '<Child t={parla.loaded([a])} />',
      '<Child {...useParla([a])} />',
      '{#if parla.loaded([a])}<i />{/if}',
      '{#key parla.loaded([a])}<i />{/key}',
      '{@html parla.loaded([a])}',
      '<div {@attach parla.loaded([a])}></div>',
      '{#each parla.loaded([a]) as t}{t}{/each}',
    ].map((markup) => `${script(' lang="ts"')}${markup}`);
    const vue = [
      '<Child :t="parla.loaded([a])" />',
      '<Child v-bind="useParla([a])" />',
      '<p>{{ parla.loaded([a]) }}</p>',
      '<Await :p="parla.load([a])" v-slot="{ t }">{{ t.a.title() }}</Await>',
    ].map((markup) => `${script(' setup lang="ts"')}<template>${markup}</template>`);
    vue.push(`${script(' setup')}<style>p { color: v-bind('parla.loaded([a])'); }</style>`);
    const astro = [
      '<Card t={await parla.load([a])} />',
      '{parla.loaded([a])}',
      '<script define:vars={{ t: parla.loaded([a]) }}></script>',
    ].map((markup) => `---\n${IMPORTS}---\n${markup}`);
    const whole = { keys: [], escaped: ['a'] };
    const each = (texts: ReadonlyArray<string>): Record<string, unknown> =>
      Object.fromEntries(texts.map((text) => [text, whole]));
    await expect(scanEach('A.svelte', svelte)).resolves.toStrictEqual(each(svelte));
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(each(vue));
    await expect(scanEach('A.astro', astro)).resolves.toStrictEqual(each(astro));
    const handler = `${script(' setup')}<template><button @click="parla.load([a])" /></template>`;
    await expect(scanEach('A.vue', [handler])).resolves.toStrictEqual({
      [handler]: { keys: [], escaped: [] },
    });
  });
});

/** The text at each called key's range, as x18n would rename it. */
async function keysAt(path: string, text: string): Promise<Array<string>> {
  const { usages } = await scanUsages({ path, text });
  return usages
    .filter(({ prefix }) => !prefix)
    .map(({ range }) => text.slice(range.start, range.end));
}

describe('template parsers', () => {
  it('fails to import a compiler the app has not installed', async () => {
    await expect(importPeer('@parlajs/no-such-compiler')).rejects.toThrow(
      '@parlajs/no-such-compiler',
    );
  });

  it('takes Astro’s compiler from 0.4, which counts offsets as JavaScript does', () => {
    expect(
      ['0.3.2', '0.4.0', '0.5.3', '1.0.0'].map((version) => countsUtf16(version)),
    ).toStrictEqual([false, true, true, true]);
  });

  it('places each key past text in other scripts and emoji', async () => {
    const markup = '<p title="é😀">é😀{t.a.x()}</p>{t.a.y()}';
    await expect(keysAt('A.svelte', `${SVELTE}<!-- 😀 -->${markup}`)).resolves.toStrictEqual([
      'x',
      'y',
    ]);
    const astro = `---\n// 😀\n${IMPORTS}const t = await parla.load([a]);\n---\n<!-- 😀 -->${markup}`;
    await expect(keysAt('A.astro', astro)).resolves.toStrictEqual(['x', 'y']);
    const vue = `${VUE}<template><!-- 😀 --><p title="é😀">é😀{{ t.a.x() }}</p><p :title="t.a.y()" /></template><style>p::after { content: '😀'; color: v-bind('t.a.z()'); }</style>`;
    await expect(keysAt('A.vue', vue)).resolves.toStrictEqual(['x', 'y', 'z']);
  });

  it('reads what a Svelte pattern runs past rest elements', async () => {
    const svelte = [
      `${SVELTE}{#each xs as [k, ...more]}{/each}{#each xs as { [t.a.x()]: v, ...rest }}{v}{/each}`,
      `${SVELTE}{#await p then { v = t.a.x() }}{v}{:catch [e = t.a.x()]}{e}{/await}`,
      `${SVELTE}<Child let:row={[v = t.a.x()]}>{v}</Child>`,
    ];
    await expect(scanEach('A.svelte', svelte)).resolves.toStrictEqual(readsX(svelte));
  });

  it('reads as nested too deeply a Svelte file past the stack its parser walks', async () => {
    const deep = `${SVELTE}${'<div>'.repeat(3000)}{t.a.x()}${'</div>'.repeat(3000)}`;
    const scan = await scanUsages({ path: 'A.svelte', text: deep });
    expect([scan.unscanned, [...scan.escaped]]).toStrictEqual([true, ['a']]);
  });

  it('reads an Astro script Astro’s compiler parses, but not a JSON one', async () => {
    const astro = [
      `${ASTRO}<script type="application/json">{ "x": "{" }</script><p>{t.a.x()}</p>`,
      `${ASTRO}<script is:inline>window.n = 1;</script><p>{t.a.x()}</p>`,
    ];
    await expect(scanEach('A.astro', astro)).resolves.toStrictEqual(readsX(astro));
    const broken = `${ASTRO}<script is:inline>window.n = {</script><p>{t.a.x()}</p>`;
    await expect(scanEach('A.astro', [broken])).resolves.toStrictEqual({
      [broken]: { keys: ['x'], escaped: ['a'] },
    });
  });

  it('reads as nested too deeply an Astro file past what its native compiler can take', async () => {
    const deep = `${ASTRO}${'<div>'.repeat(3000)}{t.a.x()}${'</div>'.repeat(3000)}`;
    const scan = await scanUsages({ path: 'A.astro', text: deep });
    expect([scan.unscanned, [...scan.escaped]]).toStrictEqual([true, ['a']]);
    const flat = `${ASTRO}${'<div><br><img src="x" /></div>'.repeat(3000)}{t.a.x()}`;
    await expect(scanEach('A.astro', [flat])).resolves.toStrictEqual(readsX([flat]));
  });

  it('reads `v-pre` content as text, as Vue does', async () => {
    const vue = [
      `${VUE}<template><div v-pre>{{ t.a.y() }}</div><p v-if="ok" /><p v-else :title="t.a.x()" /></template>`,
    ];
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(readsX(vue));
  });

  it('keeps whole a Vue file with a loop, a slot or a style binding it cannot place', async () => {
    const vue = [
      '<template><li v-for="t.a.x()">{{ t.a.x() }}</li></template>',
      '<template><Comp #default="{ x = }">{{ t.a.x() }}</Comp></template>',
      `<template><p :title="t.a.x()" /></template><style>p { color: v-bind(/* note */ t.a.x()); }</style>`,
    ].map((template) => `${VUE}${template}`);
    await expect(scanEach('A.vue', vue)).resolves.toStrictEqual(
      Object.fromEntries(vue.map((text) => [text, { keys: ['x'], escaped: ['a'] }])),
    );
  });

  it('keeps whole a Svelte file with TypeScript in its markup but not in its script', async () => {
    const svelte = SVELTE.replace(' lang="ts"', '');
    const typed = [`${svelte}<p>{t.a.x() as string}</p>`, `${SVELTE}<p>{t.a.x() as string}</p>`];
    await expect(scanEach('A.svelte', typed)).resolves.toStrictEqual({
      [typed[0] ?? '']: { keys: [], escaped: ['a'] },
      [typed[1] ?? '']: { keys: ['x'], escaped: [] },
    });
  });
});
