import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Components per kind, each reading one filler namespace. */
const COMPONENTS = 50;

const imports = (ns: string, adapter = 'vue'): Array<string> => [
  `import { useParla } from '@parlajs/${adapter}';`,
  `import { ${ns} } from './parla/namespaces/${ns}.js';`,
];

/** A key past `section0`, which `fixture.ts` fills with keys 0 to 159. */
const call = (ns: string, i: number): string => `t.${ns}.section${1 + (i % 5)}.key${i}()`;

/** One component per kind, with the template constructs each framework's parser walks. */
const COMPONENT: Record<string, (ns: string) => Array<string>> = {
  ts: (ns) => [
    ...imports(ns),
    'export function view(items: Array<string>): Array<string> {',
    `  const { t } = useParla([${ns}]);`,
    ...[161, 162, 163, 164, 165].map((i) => `  items.push(${call(ns, i)});`),
    `  return items.map((item) => \`\${item}: \${${call(ns, 166)}}\`);`,
    '}',
  ],
  vue: (ns) => [
    '<script setup lang="ts">',
    ...imports(ns),
    'defineProps<{ items: Array<string> }>();',
    `const { t } = useParla([${ns}]);`,
    '</script>',
    '<template>',
    `  <section :title="${call(ns, 161)}">`,
    `    <h1>{{ ${call(ns, 162)} }}</h1>`,
    `    <li v-for="item in items" :key="item" @click="open(item)">{{ ${call(ns, 163)} }}</li>`,
    `    <p v-if="items.length === 0">{{ ${call(ns, 164)} }}</p>`,
    `    <button type="button">{{ ${call(ns, 165)} }}</button>`,
    '  </section>',
    '</template>',
    '<style scoped>',
    'h1 { color: v-bind(color); }',
    '</style>',
  ],
  svelte: (ns) => [
    '<script lang="ts">',
    ...imports(ns, 'svelte'),
    'let { items }: { items: Array<string> } = $props();',
    `const { t } = useParla([${ns}]);`,
    '</script>',
    `<section title={${call(ns, 161)}}>`,
    `  <h1>{${call(ns, 162)}}</h1>`,
    `  {#each items as item (item)}<li onclick={() => open(item)}>{${call(ns, 163)}}</li>{/each}`,
    `  {#if items.length === 0}<p>{${call(ns, 164)}}</p>{/if}`,
    `  <button type="button">{${call(ns, 165)}}</button>`,
    '</section>',
    '<style>',
    '  h1 { color: red; }',
    '</style>',
  ],
  astro: (ns) => [
    '---',
    `import { ${ns} } from './parla/namespaces/${ns}.js';`,
    'const { items } = Astro.props;',
    `const t = await parla.load([${ns}]);`,
    '---',
    `<section title={${call(ns, 161)}}>`,
    `  <h1>{${call(ns, 162)}}</h1>`,
    `  {items.map((item: string) => <li data-item={item}>{${call(ns, 163)}}</li>)}`,
    `  {items.length === 0 && <p>{${call(ns, 164)}}</p>}`,
    `  <button type="button">{${call(ns, 165)}}</button>`,
    '</section>',
    "<script>document.querySelector('button')?.focus();</script>",
  ],
};

/** Writes `src/`'s components, the sources `usage` scans. */
export function writeSources(dir: string, namespaces: number): void {
  const src = path.join(dir, 'src');
  mkdirSync(src, { recursive: true });
  for (const [kind, component] of Object.entries(COMPONENT)) {
    for (let n = 0; n < COMPONENTS; n += 1) {
      const lines = component(`filler${n % namespaces}`);
      writeFileSync(path.join(src, `${kind}${n}.${kind}`), `${lines.join('\n')}\n`);
    }
  }
}
