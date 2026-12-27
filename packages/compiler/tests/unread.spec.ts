import { describe, expect, it } from 'vitest';

import { scanUsages } from '../src/usage/scan.ts';

const IMPORTS = `import { a } from './parla/namespaces/a.js';
import { b } from './parla/namespaces/b.js';
`;

/** What each text's hooks list and never read, in a file named `file`. */
async function unread(
  texts: ReadonlyArray<string>,
  {
    file = 'a.tsx',
    wrap = (text: string): string => `${IMPORTS}${text}`,
    callees = ['useParla'],
  } = {},
): Promise<Record<string, Array<string>>> {
  const found = await Promise.all(
    texts.map(async (text) => {
      const source = wrap(text);
      const scan = await scanUsages({ path: file, text: source }, new Set(callees));
      const names = scan.unread.map(({ range }) => source.slice(range.start, range.end));
      return [text, names] as const;
    }),
  );
  return Object.fromEntries(found);
}

const all = (texts: ReadonlyArray<string>, names: Array<string>): Record<string, Array<string>> =>
  Object.fromEntries(texts.map((text) => [text, names]));

describe('namespaces a hook lists and never reads', () => {
  it('finds one its `t` never reads', async () => {
    const texts = [
      'const { t } = useParla([a, b]);\nt.a.title();',
      'const { t: texts } = useParla([a, b]);\ntexts.a.title();',
      'const messages = useParla([a, b]);\nmessages.t.a.title();',
      'const messages = useParla([a, b]);\nconst t = messages.t;\nt.a.title();',
      'const { t } = useParla([a, b]);\nt.value.a.title();',
      'const { t } = useParla([a, b]);\nshow(t.a);',
      'const { t } = useParla([a, b, ...rest]);\nt.a.title();',
      'const { t } = useParla([a, b]);\nuseEffect(() => show(t.a.title()), [t, t.b]);',
    ];
    await expect(unread(texts)).resolves.toStrictEqual(all(texts, ['b']));
  });

  it('tells one hook’s `t` from another’s in the same file', async () => {
    const text = `function One() {
  const { t } = useParla([a, b]);
  return t.a.title();
}
function Two() {
  const { t } = useParla([a, b]);
  return t.b.title();
}`;
    await expect(unread([text])).resolves.toStrictEqual({ [text]: ['b', 'a'] });
  });

  it('leaves a `t` that goes on, or that the scan cannot follow', async () => {
    const texts = [
      'const { t } = useParla([a, b]);\nshow(t);',
      'const { t } = useParla([a, b]);\nt.a.title();\nconst page = <Child t={t} />;',
      'const { t } = useParla([a, b]);\nt[name].title();',
      'const { t } = useParla([a, b]);\nconst { a: texts, ...rest } = t;',
      'const messages = useParla([a, b]);\nshow(messages);',
      'const messages = useParla([a, b]);\nconst { a: x, b: y } = messages.t;\nshow(x, y);',
      'export const { t } = useParla([a, b]);',
      'const messages = useParla([a, b]);\nexport const t = messages.t;',
      'const { t } = useParla([a, b, ...rest]);\nshow(t);',
      'const { t } = useParla([a, b, ...rest]);\nt[name].title();',
      'const { t } = useParla(list);\nt.a.title();',
    ];
    await expect(unread(texts)).resolves.toStrictEqual(all(texts, []));
  });

  it('leaves a hook of the app’s own that returns more than `{ t }`', async () => {
    const texts = [
      'const t = useT([a, b]);\nt.a.title();',
      'const messages = useT([a, b]);\nshow(messages.locale);',
    ];
    await expect(unread(texts, { callees: ['useT'] })).resolves.toStrictEqual(all(texts, []));
  });

  it('leaves what only loads: a `load`, and a hook whose result is dropped', async () => {
    const texts = [
      'const t = await parla.load([a, b]);\nshow(t.a.title());',
      'parla.load([a, b]).then((t) => t.a.title());',
      'useParla([a, b]);',
    ];
    await expect(unread(texts)).resolves.toStrictEqual(all(texts, []));
  });
});

const SCRIPT = `${IMPORTS}const { t } = useParla([a, b]);`;

const vue = (template: string): string =>
  `<script setup lang="ts">\n${SCRIPT}\n</script>\n<template>${template}</template>`;
const svelte = (markup: string): string => `<script lang="ts">\n${SCRIPT}\n</script>\n${markup}`;
const component = (body: string): string =>
  `${IMPORTS}export function Page() {\n  const { t } = useParla([a, b]);\n  ${body}\n}`;

/** In each framework, what reads only `a`, and what reads `b` too or passes `t` on. */
const FRAMEWORKS = {
  React: {
    file: 'A.tsx',
    wrap: component,
    reads: [
      'return <p title={t.a.title()}>{t.a.title()}</p>;',
      'const title = useMemo(() => t.a.title(), [t]);\n  return <p>{title}</p>;',
    ],
    leaves: [
      'return <p title={t.b.title()}>{t.a.title()}</p>;',
      'return <Child t={t}>{t.a.title()}</Child>;',
      'return <Child {...{ t }}>{t.a.title()}</Child>;',
      'const save = useCallback(() => alert(t.b.saved()), [t]);\n  return <p onClick={save}>{t.a.title()}</p>;',
    ],
  },
  Solid: {
    file: 'A.tsx',
    wrap: component,
    reads: [
      'return <p title={t.a.title()}>{t.a.title()}</p>;',
      'const title = createMemo(() => t.a.title());\n  return <p>{title()}</p>;',
      'return <p>{t().a.title()}</p>;',
    ],
    leaves: [
      'return <Show when={open()} fallback={t.b.title()}>{t.a.title()}</Show>;',
      'return <For each={items()}>{(item) => <li>{t.a.title()}{t.b[item.key]()}</li>}</For>;',
      'return <Child t={t}>{t.a.title()}</Child>;',
      'return <Child {...{ t }}>{t.a.title()}</Child>;',
    ],
  },
  Svelte: {
    file: 'A.svelte',
    wrap: svelte,
    reads: ['<p title={t.a.title()}>{t.a.title()}</p>', '{#if open}{t.a.title()}{/if}'],
    leaves: [
      '<p title={t.b.title()}>{t.a.title()}</p>',
      '{#each items as item (item.id)}{t.a.title()}{t.b[item.key]()}{/each}',
      '{#snippet row()}{t.b.title()}{/snippet}{t.a.title()}{@render row()}',
      '{@const title = t.b.title()}{t.a.title()}{title}',
      '{@render row(t)}{t.a.title()}',
      '<Child {t} />{t.a.title()}',
      '<Child {...{ t }} />{t.a.title()}',
      '<button onclick={() => alert(t.b.saved())}>{t.a.title()}</button>',
      '<p style:--label={t.b.title()}>{t.a.title()}</p>',
    ],
  },
  Vue: {
    file: 'A.vue',
    wrap: vue,
    reads: [
      '<p :title="t.a.title()">{{ t.a.title() }}</p>',
      '<p v-if="open">{{ t.a.title() }}</p>',
    ],
    leaves: [
      '<p :title="t.b.title()">{{ t.a.title() }}</p>',
      '<li v-for="i in items" :key="i.id">{{ t.a.title() }}{{ t.b[i.key]() }}</li>',
      '<Card><template #head="{ x }">{{ t.b.title({ x }) }}</template>{{ t.a.title() }}</Card>',
      '<Child :t="t" />{{ t.a.title() }}',
      '<Child :t />{{ t.a.title() }}',
      '<Child v-bind="{ t }" />{{ t.a.title() }}',
      '<button @click="alert(t.b.saved())">{{ t.a.title() }}</button>',
      '<p v-text="t.b.title()" />{{ t.a.title() }}',
    ],
  },
};

describe('each framework’s components', () => {
  it.each(Object.entries(FRAMEWORKS))('%s', async (_, { file, wrap, reads, leaves }) => {
    await expect(unread(reads, { file, wrap })).resolves.toStrictEqual(all(reads, ['b']));
    await expect(unread(leaves, { file, wrap })).resolves.toStrictEqual(all(leaves, []));
  });

  it('leaves the `t` a Vue `setup()` returns, and a style’s `v-bind`', async () => {
    const texts = [
      `<script lang="ts">\n${IMPORTS}export default { setup() {\n  const { t } = useParla([a, b]);\n  return { t };\n} };\n</script>\n<template>{{ t.a.title() }}</template>`,
      `${vue('{{ t.a.title() }}')}\n<style>p::after { content: v-bind('t.b.title()'); }</style>`,
    ];
    await expect(unread(texts, { file: 'A.vue', wrap: (text) => text })).resolves.toStrictEqual(
      all(texts, []),
    );
  });

  it('finds none in a template it cannot read whole', async () => {
    const text = `<script setup lang="ts">\n${SCRIPT}\nt.a.title();\n</script>\n<template lang="pug">\np {{ t.b.title() }}\n</template>`;
    await expect(
      unread([text], { file: 'A.vue', wrap: (source) => source }),
    ).resolves.toStrictEqual({ [text]: [] });
  });
});
