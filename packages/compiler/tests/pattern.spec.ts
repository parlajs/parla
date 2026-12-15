import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { beforeEach, describe, expect, it } from 'vitest';

import { icu } from '../../format-icu/src/index.ts';
import { ConfigError } from '../src/config/config.ts';
import { loadConfig } from '../src/config/load.ts';
import { fromPattern } from '../src/config/pattern.ts';

const dir = fileURLToPath(new URL('../../../.tmp/pattern-test', import.meta.url));
const source = (file: string): string =>
  JSON.stringify(pathToFileURL(path.join(import.meta.dirname, '../..', file)).href);

function put(file: string, content: unknown): void {
  const target = path.join(dir, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content));
}

/** A config of `namespaces`, an expression that may call `fromPattern` with `icu` and `mf2`. */
const config = (namespaces: string): string =>
  `import { fromPattern } from ${source('compiler/src/index.ts')};
import { icu } from ${source('format-icu/src/index.ts')};
import { mf2 } from ${source('format-mf2/src/index.ts')};
globalThis.parlaLoads = (globalThis.parlaLoads ?? 0) + 1;
export default { locales: ['en', 'it'], namespaces: ${namespaces} };
`;

/**
 * Runs `body` after `loadConfig` and `fs` are imported, and returns what it prints: in a process of
 * its own, as here Vite, not Node, would cache what the config imports.
 */
function run(body: string): unknown {
  put(
    'run.ts',
    `import { rmSync, writeFileSync } from 'node:fs';
import { loadConfig } from ${source('compiler/src/config/load.ts')};
const at = (file: string): string => import.meta.dirname + '/' + file;
const names = async (): Promise<Array<string>> =>
  (await loadConfig(import.meta.dirname)).namespaces.map((ns) => ns.name + ':' + ns.format.name);
${body}`,
  );
  return JSON.parse(
    execFileSync(process.execPath, [path.join(dir, 'run.ts')], { encoding: 'utf8', stdio: 'pipe' }),
  );
}

/** Each namespace of the config in `dir`, loaded here, with its format's name. */
async function names(): Promise<Array<string>> {
  const { namespaces } = await loadConfig(dir);
  return namespaces.map((ns) => `${ns.name}:${ns.format.name}`);
}

describe(fromPattern, () => {
  beforeEach(() => {
    rmSync(dir, { recursive: true, force: true });
    put('locales/en/app.json', { a: 'A' });
    put('locales/it/app.json', { a: 'A' });
    put('locales/it/extra.json', { b: 'B' });
    put('locales/en/scope_audit.json', { c: 'C' });
    put('locales/en/notes.txt', 'no catalog');
  });

  it('finds a namespace per name under any locale; an entry of its own wins by name or path', async () => {
    put(
      'parla.config.ts',
      config(`{
  ...fromPattern('locales/{locale}/{namespace}.json', icu),
  scopeAudit: { format: mf2, path: 'locales/{locale}/scope_audit.json' },
  extra: { format: mf2, path: 'other/{locale}/extra.json' },
}`),
    );
    await expect(names()).resolves.toStrictEqual(['app:icu', 'extra:mf2', 'scopeAudit:mf2']);
  });

  it('finds what is added or removed at the next load, without importing the config again', () => {
    put('parla.config.ts', config(`fromPattern('locales/{locale}/{namespace}.json', icu)`));
    expect(
      run(`const first = await names();
writeFileSync(at('locales/en/more.json'), '{}');
rmSync(at('locales/it/extra.json'));
const config = await loadConfig(import.meta.dirname);
console.log(JSON.stringify([
  first,
  config.namespaces.map((ns) => ns.name),
  globalThis.parlaLoads,
  [at('locales/de/new.json'), at('locales/en/notes.txt'), at('other/en/x.json')].map(config.watches),
]));`),
    ).toStrictEqual([
      ['app:icu', 'extra:icu', 'scope_audit:icu'],
      ['app', 'more', 'scope_audit'],
      1,
      [true, false, false],
    ]);
  });

  it('reads each config’s folder while another config loads', () => {
    put('parla.config.ts', config(`fromPattern('locales/{locale}/{namespace}.json', icu)`));
    put('other/parla.config.ts', config(`fromPattern('{locale}/{namespace}.json', icu)`));
    put('other/en/other.json', {});
    // `other` is cached: its second load sets and clears the folder while the first config loads.
    expect(
      run(`const load = async (dir: string): Promise<Array<string>> =>
  (await loadConfig(dir)).namespaces.map((ns) => ns.name);
await load(at('other'));
console.log(JSON.stringify(await Promise.all([load(import.meta.dirname), load(at('other'))])));`),
    ).toStrictEqual([['app', 'extra', 'scope_audit'], ['other']]);
  });

  it('names the file whose name is no identifier, unless an entry of its own lists it', async () => {
    put('locales/en/scope-audit.json', {});
    put('parla.config.ts', config(`fromPattern('locales/{locale}/{namespace}.json', icu)`));
    await expect(names()).rejects.toThrow(
      'locales/en/scope-audit.json: "scope-audit" is no identifier',
    );
    put(
      'parla.config.ts',
      config(`{
  ...fromPattern('locales/{locale}/{namespace}.json', icu),
  scopeAudit2: { format: icu, path: 'locales/{locale}/scope-audit.json' },
}`),
    );
    await expect(names()).resolves.toContain('scopeAudit2:icu');
  });

  it('fails a config whose pattern matches no file', async () => {
    put('parla.config.ts', config(`fromPattern('nowhere/{locale}/{namespace}.json', icu)`));
    await expect(names()).rejects.toThrow('matches no file');
  });

  it('reads patterns from `root` for another importer, and needs it', () => {
    expect(fromPattern('locales/{locale}/{namespace}.json', icu, { root: dir })).toStrictEqual({
      app: {
        format: icu,
        path: path.join(dir, 'locales/{locale}/app.json'),
        pattern: path.join(dir, 'locales/{locale}/{namespace}.json'),
      },
      extra: {
        format: icu,
        path: path.join(dir, 'locales/{locale}/extra.json'),
        pattern: path.join(dir, 'locales/{locale}/{namespace}.json'),
      },
      scope_audit: {
        format: icu,
        path: path.join(dir, 'locales/{locale}/scope_audit.json'),
        pattern: path.join(dir, 'locales/{locale}/{namespace}.json'),
      },
    });
    expect(() => fromPattern('locales/{locale}/{namespace}.json', icu)).toThrow(ConfigError);
  });

  it('skips a file where a folder is due, and fails a pattern that finds nothing or lacks a token', () => {
    put('locales/README.md', 'not a locale');
    expect(
      Object.keys(fromPattern('locales/{locale}/{namespace}.json', icu, { root: dir })),
    ).toStrictEqual(['app', 'extra', 'scope_audit']);
    expect(() => fromPattern('nowhere/{locale}/{namespace}.json', icu, { root: dir })).toThrow(
      'matches no file',
    );
    expect(() => fromPattern('locales/{namespace}.json', icu, { root: dir })).toThrow(
      'needs {locale} and one {namespace}',
    );
  });
});
