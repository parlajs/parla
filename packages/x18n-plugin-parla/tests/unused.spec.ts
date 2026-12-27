import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createMemoryHost, createProject, resolveConfig } from '@x18n/core';
import type { MessageTree, Plugin } from '@x18n/core';
import { beforeAll, describe, expect, it } from 'vitest';

import parla from '../src/index.ts';

const root = fileURLToPath(new URL('../../../.tmp/x18n-unused-test', import.meta.url));
const icu = pathToFileURL(fileURLToPath(new URL('../../format-icu/src/index.ts', import.meta.url)));

const CATALOGS = {
  'locales/en/a.json': '{ "title": "T", "gone": "G", "errors": { "x": "X", "y": "Y" } }',
  'locales/en/b.json': '{ "hello": "H", "bye": "B" }',
  'locales/en/value.json': '{ "title": "T", "other": "O" }',
};

const IMPORTS = `import { a } from './parla/namespaces/a.js';
import { b } from './parla/namespaces/b.js';
`;

// `@x18n/cli`, which brings x18n's JSON format, is not installed.
const json: Plugin = {
  name: 'json',
  formats: [
    {
      id: 'json',
      extensions: ['json'],
      parse: (text) => ({ tree: JSON.parse(text) as MessageTree }),
      serialize: (tree) => JSON.stringify(tree),
    },
  ],
};

/** What x18n reports unused, and what `planUnused()` would delete, with `sources` as the app's files. */
async function unused(
  sources: Readonly<Record<string, string>>,
  include = ['src/**', 'parla.config.ts'],
): Promise<{
  unused: Array<string>;
  deleted: Array<string>;
  undefined: Array<string>;
  unscanned?: Array<string>;
}> {
  // A config is imported once per path, so each run writes its own.
  const dir = mkdtempSync(path.join(root, 'run-'));
  const namespaces = Object.fromEntries(
    ['a', 'b', 'value'].map((name) => [
      name,
      { format: 'icu', path: `locales/{locale}/${name}.json` },
    ]),
  );
  const files: Record<string, string> = {
    ...CATALOGS,
    'parla.config.ts': `import { icu } from '${icu.href}';\nexport default { locales: ['en'], namespaces: ${JSON.stringify(namespaces).replaceAll('"icu"', 'icu')} };\n`,
    'src/routes.ts': `${IMPORTS}import { value } from './parla/namespaces/value.js';\nexport const routes = [{ path: '/', meta: { namespaces: [a, b, value] } }];\n`,
    ...sources,
  };
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
  }
  const host = createMemoryHost(files, dir);
  const config = {
    resources: [],
    namespace: { separator: ':' },
    usage: { include },
    plugins: [parla({ configs: ['parla.config.ts'] }), json],
  };
  const setup = await resolveConfig({ host, config, builtins: { plugins: [], presets: {} } });
  const project = createProject({ host, setup });
  await project.ready;
  const deleted = project.planUnused().keys.map(({ key }) => key);
  const { unused: keys, undefinedUsages, diagnostics } = project.analyze();
  const unscanned = diagnostics.filter(({ code }) => code === 'parla-config-unscanned');
  return {
    unused: [...keys],
    deleted,
    undefined: undefinedUsages.map(({ key }) => String(key)),
    ...(unscanned.length > 0 && { unscanned: unscanned.map(({ message }) => message) }),
  };
}

const ALL = [
  'a:errors.x',
  'a:errors.y',
  'a:gone',
  'a:title',
  'b:bye',
  'b:hello',
  'value:other',
  'value:title',
];
const but = (...used: Array<string>): Array<string> =>
  ALL.filter((key) => !used.some((name) => key === name || key.startsWith(`${name}:`)));

const ANY = `${IMPORTS}const { t } = useParla(page.namespaces);\n`;
const VUE = `<script setup lang="ts">\n${IMPORTS}const { t } = useParla([a, b]);\n</script>\n`;

describe('x18n through the plugin', () => {
  beforeAll(() => {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
  });

  it('counts every key of a namespace read where the scan cannot follow as used', async () => {
    const cases: Array<[Record<string, string>, Array<string>]> = [
      [
        { 'src/App.tsx': `${IMPORTS}const { t } = useParla([a, b]);\n<X t={t} />;\n` },
        but('a', 'b'),
      ],
      [{ 'src/glob.ts': "export const all = import.meta.glob('./parla/namespaces/*.js');\n" }, []],
      [
        {
          'src/routes.ts':
            "export const About = lazy(() => import('@/pages/About'));\nexport const A = lazy(() => import('#ns/a.js'));\n",
        },
        but('a'),
      ],
      [{ 'src/App.tsx': `${ANY}show(t);\n` }, []],
      [
        {
          'src/index.ts':
            "export { b } from './parla/namespaces/b.js';\nexport * from './parla/namespaces/value.js';\n",
        },
        but('b', 'value'),
      ],
      [{ 'src/App.vue': `${VUE}<template><Child :t="t" /></template>\n` }, but('a', 'b')],
    ];
    const results = await Promise.all(cases.map(async ([sources]) => unused(sources)));
    expect(results).toStrictEqual(
      cases.map(([, keys]) => ({ unused: keys, deleted: [], undefined: [] })),
    );
  });

  it('reads a member of a message as the message, and every file the CLI reads', async () => {
    const cases: Array<[Record<string, string>, Array<string>]> = [
      [
        { 'src/App.ts': `${ANY}t.a.title.bind(null);\nt.a.gone.name;\nt.b.hello.call(null);\n` },
        but('a:title', 'a:gone', 'b:hello'),
      ],
      [
        {
          'src/load.cts': `async function f() {\n  const t = await parla.load(p.namespaces);\n  return t.a.title();\n}\n`,
        },
        but('a:title'),
      ],
      [
        { 'src/load.cjs': "const { a } = require('./parla/namespaces/a.js');\nshow(a);\n" },
        but('a'),
      ],
      [
        { 'src/page.mdx': "import { a } from '../parla/namespaces/a.js';\n\n<Title t={a} />\n" },
        but('a'),
      ],
      [
        {
          'src/guard.ts': `${IMPORTS}router.beforeEach(async (to) => {\n  const t = await parla.load(to.meta.namespaces, to.params.locale);\n  t.a.title();\n});\n`,
        },
        but('a:title'),
      ],
      [{ 'src/Ref.ts': `${ANY}t.value.title();\n` }, but('value:title')],
      [
        {
          'src/yaml.ts':
            "import yaml from 'js-yaml';\nconst data = yaml.load(text);\ndata.user.name();\nshow(data);\n",
          'src/store.ts': 'const data = await store.load(id);\ndata.user.name();\n',
          'node_modules/js-yaml/package.json': '{}',
        },
        ALL,
      ],
      // An app's own instance, behind an alias or from a workspace package.
      [
        {
          'src/i18n.ts': `import { parla } from '@acme/i18n';\nconst t = await parla.load(page.namespaces);\nt.a.title();\n`,
        },
        but('a:title'),
      ],
    ];
    const results = await Promise.all(cases.map(async ([sources]) => unused(sources)));
    expect(results).toStrictEqual(
      cases.map(([, keys]) => ({ unused: keys, deleted: [], undefined: [] })),
    );
  });

  it('reports unused keys but deletes none, unless it scans no Parla config', async () => {
    await expect(unused({}, ['src/**'])).resolves.toStrictEqual({
      unused: ALL,
      deleted: ALL,
      undefined: [],
      unscanned: [
        "x18n does not scan parla.config.ts, so it may delete Parla's messages: add it to usage.include.",
      ],
    });
  });
});
