import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { runCommand } from '../src/command.ts';
import type { CommandRun } from '../src/command.ts';
import type { Diagnostic } from '../src/diagnostics.ts';

import { configModule, FORMATS } from './fixture-config.ts';

const tmp = fileURLToPath(new URL('../../../.tmp/command-test', import.meta.url));
const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

function put(file: string, content: unknown): void {
  const target = path.join(tmp, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
}

const CONFIG = configModule({
  locales: ['en', 'it'],
  namespaces: { app: { format: 'icu', path: 'locales/{locale}/app.json' } },
});

/** `app` in en and it: it leaves out `b` and `c`, and has `old`, which en does not. */
function fixture(): void {
  rmSync(tmp, { recursive: true, force: true });
  put('parla.config.ts', CONFIG);
  put('locales/en/app.json', { a: 'A', b: 'B', c: 'C' });
  put('locales/it/app.json', { a: 'A', old: 'Vecchio' });
}

/** es, es-AR and fr fall back, each lacking `b`, es the `more` file too; es-MX lacks all. */
function gapsFixture(): void {
  rmSync(tmp, { recursive: true, force: true });
  put(
    'parla.config.ts',
    configModule({
      locales: ['en', 'it', 'es', 'es-MX', 'es-AR', 'fr'],
      // es-MX borrows from its base alone: pt, not in locales, lends only formats; it, after en, none
      fallbacks: {
        es: ['it'],
        'es-MX': ['pt', 'es', 'en', 'it'],
        'es-AR': ['it', 'es'],
        fr: ['en'],
      },
      namespaces: {
        app: { format: 'icu', path: 'locales/{locale}/app.json' },
        more: { format: 'icu', path: 'locales/{locale}/more.json' },
      },
    }),
  );
  for (const locale of ['en', 'it']) {
    put(`locales/${locale}/app.json`, { a: 'A', b: 'B' });
    put(`locales/${locale}/more.json`, { hi: 'Hi' });
  }
  put('locales/es/app.json', { a: 'A' });
  put('locales/es-MX/app.json', {});
  put('locales/es-AR/app.json', { a: 'A' });
  put('locales/es-AR/more.json', { hi: 'Hola' });
  put('locales/fr/app.json', { a: 'A' });
  put('locales/fr/more.json', { hi: 'Salut' });
}

const MISSING =
  'warning [missing-translation] app › it › b, c: untranslated, using "en" (locales/it/app.json)';
const UNKNOWN =
  'warning [unknown-key] app › it › old: not in "en", so dropped: add it there or remove it (locales/it/app.json:3:3)';

/** `app` in en, whose `b` no source reads. */
function pruneFixture(usage: object): void {
  fixture();
  put(
    'parla.config.ts',
    configModule({
      locales: ['en'],
      namespaces: { app: { format: 'icu', path: 'locales/{locale}/app.json' } },
      usage,
    }),
  );
  put('locales/en/app.json', { a: 'Read', b: 'Unread' });
  put(
    'src/App.ts',
    "import { app } from './parla/namespaces/app.js';\nconst { t } = useParla([app]);\nt.app.a();\n",
  );
}

const PRUNE = { include: ['src/*.ts'], prune: true };

const chunk = (): string => readFileSync(path.join(tmp, 'src/parla/messages/en/app.js'), 'utf8');

/** Runs `parla <args>` in the fixture, keeping what it prints. */
async function parla(
  ...args: Array<string>
): Promise<{ run: CommandRun; out: Array<string>; err: Array<string> }> {
  const out: Array<string> = [];
  const err: Array<string> = [];
  const run = await runCommand(args, {
    cwd: tmp,
    log: (line) => {
      out.push(line);
    },
    error: (line) => {
      err.push(line);
    },
  });
  return { run, out, err };
}

/** The `unused-key` lines. */
const codes = (out: Array<string>): Array<string> =>
  out.filter((line) => line.includes('[unused-key]'));

/** A summary line, its timing left out. */
const summary = (line: string | undefined): string => (line ?? '').replace(/ · \d+ms/, '');

describe('parla', () => {
  it('prints help, and fails on a missing or unknown command', async () => {
    fixture();
    const help = await parla('--help');
    expect(help.run.code).toBe(0);
    expect(help.out[0]).toMatch(/^Usage: parla <command>/);
    const none = await parla();
    expect(none.run.code).toBe(1);
    const unknown = await parla('deploy');
    expect(unknown.run.code).toBe(1);
    expect(unknown.err).toStrictEqual(['parla: unknown command "deploy"']);
    expect(unknown.out[0]).toMatch(/^Usage/);
  });

  it('prints its version', async () => {
    const { version } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    for (const flag of ['--version', '-v']) {
      // oxlint-disable-next-line no-await-in-loop -- one run at a time
      const { run, out } = await parla(flag);
      expect(run.code).toBe(0);
      expect(out).toStrictEqual([version]);
    }
  });

  it('names a package the config imports that is not installed', async () => {
    fixture();
    put('parla.config.ts', "import { yaml } from '@parlajs/format-yaml';\nexport default {};\n");
    const { err } = await parla('check');
    expect(err[0]).toMatch(
      /Cannot find package '@parlajs\/format-yaml' .*: install @parlajs\/format-yaml as a devDependency$/,
    );
  });

  it('explains an unknown option in one line', async () => {
    fixture();
    const { run, out, err } = await parla('build', '--fast');
    expect(run.code).toBe(1);
    expect(out).toStrictEqual([]);
    expect(err).toHaveLength(1);
    expect(err[0]).toMatch(/^parla: Unknown option '--fast'/);
  });

  it('checks without writing: one line per problem, then a summary', async () => {
    fixture();
    const { run, out } = await parla('check');
    expect(run.code).toBe(0);
    expect(out.slice(0, -1)).toStrictEqual([UNKNOWN, MISSING]);
    expect(summary(out.at(-1))).toBe(
      'parla check: 1 namespace × 2 locales · 0 errors · 2 warnings',
    );
    expect(existsSync(path.join(tmp, 'src'))).toBe(false);
  });

  it('fails on warnings with --strict', async () => {
    fixture();
    const warned = await parla('check', '--strict');
    expect(warned.run.code).toBe(1);
    put('locales/it/app.json', { a: 'A', b: 'B', c: 'C' });
    const clean = await parla('check', '--strict');
    expect(clean.run.code).toBe(0);
  });

  describe('--gaps', () => {
    it("leaves a fallback locale's gaps alone without it", async () => {
      gapsFixture();
      const { run, out } = await parla('check', '--strict');
      expect(run.code).toBe(0);
      expect(out.slice(0, -1)).toStrictEqual([]);
    });

    it("reports a fallback locale's gaps, naming the fallback, and leaves a base's child alone", async () => {
      gapsFixture();
      const { run, out } = await parla('check', '--gaps');
      expect(run.code).toBe(0);
      expect(out.slice(0, -1)).toStrictEqual([
        'warning [missing-translation] app › es › b: untranslated, using "it" (locales/es/app.json)',
        'warning [missing-translation] app › es-AR › b: untranslated, using "it" (locales/es-AR/app.json)',
        'warning [missing-translation] app › fr › b: untranslated, using "en" (locales/fr/app.json)',
        'warning [missing-file] more › es: no such file: create it (locales/es/more.json)',
      ]);
    });

    it('fails with --strict', async () => {
      gapsFixture();
      const { run, out } = await parla('check', '--strict', '--gaps');
      expect(run.code).toBe(1);
      expect(summary(out.at(-1))).toBe(
        'parla check: 2 namespaces × 6 locales · 0 errors · 4 warnings',
      );
    });

    it('works only with check', async () => {
      fixture();
      const { run, err } = await parla('build', '--gaps');
      expect(run.code).toBe(1);
      expect(err).toStrictEqual(['parla: --gaps works only with check']);
    });
  });

  describe('--prune', () => {
    it('cuts the messages no source reads from outDir', async () => {
      pruneFixture(PRUNE);
      await parla('build', '--prune');
      expect(chunk()).not.toContain('Unread');
    });

    it('is undone by the next build without it, or a watcher', async () => {
      pruneFixture(PRUNE);
      await parla('build', '--prune');
      await parla('build');
      expect(chunk()).toContain('Unread');
      await parla('build', '--prune');
      // `--no-prune`, harmless, as a watcher never prunes.
      const { run } = await parla('build', '--watch', '--no-prune');
      run.close();
      expect(chunk()).toContain('Unread');
    });

    it('needs usage.prune, and works only with build, without --watch', async () => {
      pruneFixture({ include: ['src/*.ts'] });
      const missing = await parla('build', '--prune');
      expect(missing.run.code).toBe(1);
      expect(missing.err).toStrictEqual(['parla: pruning outDir needs usage.prune in the config']);
      expect(existsSync(path.join(tmp, 'src/parla'))).toBe(false);
      for (const [args, message] of [
        [['check', '--no-prune'], '--no-prune works only with build'],
        [['build', '--watch', '--prune'], '--prune works only without --watch'],
      ] as const) {
        // oxlint-disable-next-line no-await-in-loop -- one run at a time
        const { run, err } = await parla(...args);
        expect(run.code).toBe(1);
        expect(err).toStrictEqual([`parla: ${message}`]);
      }
    });
  });

  describe('--unused', () => {
    it('reports the messages no source reads, in check alone', async () => {
      pruneFixture(PRUNE);
      const plain = await parla('check');
      expect(codes(plain.out)).toStrictEqual([]);
      const asked = await parla('check', '--unused');
      expect(codes(asked.out)).toStrictEqual([
        'warning [unused-key] app › en › b: no source in usage reads it, so pruning leaves it out (locales/en/app.json:3:3)',
      ]);
      for (const args of [['build'], ['build', '--prune']]) {
        // oxlint-disable-next-line no-await-in-loop -- one run at a time
        const { run, out } = await parla(...args);
        expect({ args, code: run.code, unused: codes(out) }).toStrictEqual({
          args,
          code: 0,
          unused: [],
        });
      }
    });

    it('needs usage, and works only with check', async () => {
      fixture();
      const missing = await parla('check', '--unused');
      expect(missing.run.code).toBe(1);
      expect(missing.err).toStrictEqual([
        'parla: reporting unused messages needs usage in the config',
      ]);
      pruneFixture(PRUNE);
      for (const args of [
        ['build', '--unused'],
        ['build', '--watch', '--unused'],
        ['init', '--no-unused'],
      ]) {
        // oxlint-disable-next-line no-await-in-loop -- one run at a time
        const { run, err } = await parla(...args);
        expect(run.code).toBe(1);
        expect(err).toStrictEqual([`parla: ${args.at(-1)} works only with check`]);
      }
    });
  });

  it('prints every diagnostic as JSON, one per key', async () => {
    fixture();
    const { run, out } = await parla('check', '--json');
    expect(run.code).toBe(0);
    expect(out).toHaveLength(1);
    const diagnostics = JSON.parse(out[0] ?? '') as Array<Diagnostic>;
    expect(diagnostics.map((d) => `${d.code}:${d.key ?? ''}`)).toStrictEqual([
      'unknown-key:old',
      'missing-translation:b',
      'missing-translation:c',
    ]);
  });

  it("types a diagnostic's level by its code", () => {
    type LevelOf<C> = (Diagnostic & { code: C })['level'];
    expectTypeOf<LevelOf<'param-mismatch'>>().toEqualTypeOf<'error'>();
    expectTypeOf<LevelOf<'unknown-key'>>().toEqualTypeOf<'warning'>();
    expectTypeOf<LevelOf<'missing-file'>>().toEqualTypeOf<'error' | 'warning'>();
  });

  it('builds, and fails on a catalog error', async () => {
    fixture();
    const built = await parla('build');
    expect(built.run.code).toBe(0);
    expect(summary(built.out.at(-1))).toMatch(/^parla build: .* · 2 warnings · 6 files written$/);
    put('locales/en/app.json', { a: 'A', b: 'B', c: '{oops' });
    const broken = await parla('build');
    expect(broken.run.code).toBe(1);
    expect(broken.out[0]).toMatch(/^error {3}\[invalid-syntax\] app › en › c:/);
    expect(summary(broken.out.at(-1))).toMatch(/· 1 error · 2 warnings · 3 files written$/);
  });

  it('counts the files a build removed', async () => {
    fixture();
    await parla('build');
    put('parla.config.ts', CONFIG.replace(`"it"`, `"en-GB"`));
    put('locales/en-GB/app.json', { a: 'A', b: 'B', c: 'C' });
    const { out } = await parla('build');
    expect(summary(out.at(-1))).toMatch(/ · \d+ files written · 1 removed$/);
  });

  it('reads the config named by -c, and explains one it cannot load', async () => {
    fixture();
    put('other/parla.config.ts', "export default { locales: ['en'] };\n");
    const other = await parla('check', '-c', 'other/parla.config.ts');
    expect(summary(other.out.at(-1))).toBe(
      'parla check: 0 namespaces × 1 locale · 0 errors · 0 warnings',
    );
    rmSync(path.join(tmp, 'parla.config.ts'));
    const missing = await parla('check');
    expect(missing.run.code).toBe(1);
    expect(missing.err).toStrictEqual([`parla: No parla.config.ts in ${tmp}`]);
  });

  it('watches only with build, and takes one command', async () => {
    fixture();
    const watch = await parla('check', '--watch');
    expect(watch.run.code).toBe(1);
    expect(watch.err).toStrictEqual(['parla: --watch works only with build']);
    watch.run.close();
    const extra = await parla('build', 'nope');
    expect(extra.run.code).toBe(1);
    expect(extra.err).toStrictEqual(['parla: unexpected argument "nope"']);
    expect(existsSync(path.join(tmp, 'src'))).toBe(false);
  });

  it('prints a config error as JSON with --json', async () => {
    fixture();
    rmSync(path.join(tmp, 'parla.config.ts'));
    const { run, out, err } = await parla('check', '--json');
    expect(run.code).toBe(1);
    expect(err).toStrictEqual([]);
    expect(JSON.parse(out[0] ?? '')).toStrictEqual([
      { level: 'error', code: 'invalid-config', message: `No parla.config.ts in ${tmp}` },
    ]);
    const named = await parla('check', '--json', '-c', 'missing.ts');
    expect(JSON.parse(named.out[0] ?? '')).toStrictEqual([
      { level: 'error', code: 'invalid-config', message: `No missing.ts in ${tmp}` },
    ]);
  });
});

/** Long enough for a rebuild that should not happen. */
const settle = async (): Promise<void> => {
  await new Promise((resolve) => {
    setTimeout(resolve, 300);
  });
};

const isSummary = (line: string): boolean => line.startsWith('parla build:');

/**
 * Writes `file` until a rebuild prints its summary, as a write before the watcher is ready goes
 * unseen; then the lines since, summaries left out, and the last summary.
 */
async function edit(
  out: Array<string>,
  writes: Record<string, unknown>,
): Promise<{ lines: Array<string>; last: string }> {
  const from = out.length;
  await vi.waitFor(
    () => {
      for (const [file, content] of Object.entries(writes)) {
        put(file, content);
      }
      expect(out.slice(from).some((line) => isSummary(line))).toBe(true);
    },
    { timeout: 5000, interval: 150 },
  );
  await settle();
  const since = out.slice(from);
  return {
    lines: since.filter((line) => !isSummary(line)),
    last: summary(since.findLast((line) => isSummary(line))),
  };
}

describe('parla build --watch', { timeout: 20_000 }, () => {
  let watching: CommandRun | undefined;

  afterEach(() => {
    watching?.close();
    watching = undefined;
  });

  it('repeats no warning, and ignores files that are not catalogs', async () => {
    fixture();
    const { run, out, err } = await parla('build', '--watch');
    watching = run;
    expect(run.code).toBe(0);
    expect(out.slice(0, 2)).toStrictEqual([UNKNOWN, MISSING]);
    expect(out.at(-1)).toBe('parla: watching 3 folders');

    // the same problems: only the summary
    let edited = await edit(out, { 'locales/it/app.json': { a: 'Uno', old: 'Vecchio' } });
    expect(edited.lines).toStrictEqual([]);
    expect(edited.last).toMatch(/· 2 warnings · \d+ files written$/);

    // a new problem: only its key
    edited = await edit(out, { 'locales/it/app.json': { old: 'Vecchio' } });
    expect(edited.lines).toStrictEqual([
      'warning [missing-translation] app › it › a: untranslated, using "en" (locales/it/app.json)',
    ]);

    // a file beside the catalogs: no rebuild
    const from = out.length;
    put('locales/it/notes.txt', 'not a catalog');
    await settle();
    expect(out.slice(from)).toStrictEqual([]);

    // a broken config: one error, not repeated by other saves, and still watching
    await vi.waitFor(
      () => {
        put('parla.config.ts', 'throw new Error("boom");\n');
        expect(err).toHaveLength(1);
      },
      { timeout: 5000, interval: 150 },
    );
    expect(err[0]).toMatch(/^parla: Cannot load .*parla\.config\.ts: boom$/);
    put('parla.config.ts', 'throw new Error("boom"); // again\n');
    await settle();
    put('parla.config.ts', 'throw new Error("boom"); // and again\n');
    await settle();
    expect(err).toHaveLength(1);
    edited = await edit(out, {
      'parla.config.ts': CONFIG,
      'locales/it/app.json': { a: 'A', b: 'B', c: 'C' },
    });
    expect(edited.last).toMatch(/· 0 warnings/);
  });

  it('follows catalogs the config adds, in a folder made later', async () => {
    fixture();
    put('locales/it/app.json', { a: 'A', b: 'B', c: 'C' });
    const { run, out } = await parla('build', '--watch');
    watching = run;
    // `more` is in a folder that does not exist yet
    await edit(out, {
      'parla.config.ts': CONFIG.replace(
        '"namespaces":{',
        '"namespaces":{"more":{"format":"icu","path":"more/{locale}/more.json"},',
      ),
    });
    put('more/en/more.json', { hi: 'Hi' });
    put('more/it/more.json', { hi: 'Ciao' });
    await vi.waitFor(
      () => {
        expect(summary(out.at(-1))).toMatch(/2 namespaces × 2 locales · 0 errors · 0 warnings/);
      },
      { timeout: 5000 },
    );
    await settle();
    const { lines } = await edit(out, { 'more/it/more.json': {} });
    expect(lines).toStrictEqual([
      'warning [missing-translation] more › it › hi: untranslated, using "en" (more/it/more.json)',
    ]);
  });
});

/** A config that makes a namespace of each file in `locales/en`. */
const FROM_DISK = `import { readdirSync } from 'node:fs';
${FORMATS}const files = readdirSync(new URL('locales/en', import.meta.url)).filter((f) => f.endsWith('.json'));
if (files.includes('bad.json')) throw new Error('bad');
export default {
  locales: ['en', 'it'],
  formats: { icu },
  namespaces: Object.fromEntries(
    files.map((f) => [f.slice(0, -5), { format: 'icu', path: 'locales/{locale}/' + f }]),
  ),
};
`;

/** What the config of 'is not loaded again' counts. */
const loads = (): number => (globalThis as unknown as { parlaLoads: number }).parlaLoads;

describe('a config that lists its catalogs from disk', { timeout: 20_000 }, () => {
  let watching: CommandRun | undefined;

  afterEach(() => {
    watching?.close();
    watching = undefined;
  });

  it('is loaded again when a catalog is added or removed', async () => {
    fixture();
    put('locales/it/app.json', { a: 'A', b: 'B', c: 'C' });
    put('parla.config.ts', FROM_DISK);
    const { run, out, err } = await parla('build', '--watch');
    watching = run;
    const prints = async (pattern: RegExp): Promise<void> => {
      await vi.waitFor(
        () => {
          expect(summary(out.findLast((line) => isSummary(line)))).toMatch(pattern);
        },
        { timeout: 5000 },
      );
    };
    const { last } = await edit(out, {
      'locales/en/more.json': { hi: 'Hi' },
      'locales/it/more.json': { hi: 'Ciao' },
    });
    expect(last).toMatch(/2 namespaces × 2 locales · 0 errors · 0 warnings/);
    // the added one is followed as any other
    const edited = await edit(out, { 'locales/it/more.json': {} });
    expect(edited.lines).toStrictEqual([
      'warning [missing-translation] more › it › hi: untranslated, using "en" (locales/it/more.json)',
    ]);
    // one it cannot load, then another set of files: not the failure Node keeps
    put('locales/en/bad.json', {});
    await vi.waitFor(
      () => {
        expect(err).toHaveLength(1);
      },
      { timeout: 5000 },
    );
    rmSync(path.join(tmp, 'locales/en/bad.json'));
    put('locales/en/third.json', { x: 'X' });
    await prints(/3 namespaces/);
    rmSync(path.join(tmp, 'locales/en/third.json'));
    rmSync(path.join(tmp, 'locales/en/more.json'));
    await prints(/1 namespace × 2 locales · 0 errors · 0 warnings/);
  });

  it('is not loaded again for other changes', async () => {
    fixture();
    put(
      'parla.config.ts',
      `globalThis.parlaLoads = (globalThis.parlaLoads ?? 0) + 1;\n${FROM_DISK}`,
    );
    const { run, out } = await parla('build', '--watch');
    watching = run;
    const before = loads();
    await edit(out, { 'locales/en/app.json': { a: 'One' } });
    put('locales/en/notes.txt', 'not a catalog');
    await edit(out, { 'locales/en/app.json': { a: 'Two' } });
    expect(loads()).toBe(before);
  });
});

/** Runs the bin itself, as a terminal would. */
const bin = (...args: Array<string>): { code: number | null; stdout: string; stderr: string } => {
  const ran = spawnSync(process.execPath, ['--conditions=@parlajs/source', cli, ...args], {
    cwd: tmp,
    encoding: 'utf8',
  });
  return { code: ran.status, stdout: ran.stdout, stderr: ran.stderr };
};

describe('the parla bin', () => {
  it('prints to the terminal and exits with the code', () => {
    fixture();
    const ok = bin('check');
    expect(ok.code).toBe(0);
    expect(ok.stdout.split('\n').slice(0, 2)).toStrictEqual([UNKNOWN, MISSING]);
    const strict = bin('check', '--strict');
    expect(strict.code).toBe(1);
    const bad = bin('check', '--fast');
    expect(bad.code).toBe(1);
    expect(bad.stderr).toMatch(/^parla: Unknown option '--fast'/);
  });

  it('tells where a config fails', () => {
    fixture();
    // A fresh process: Vitest's own imports lose the position.
    put('parla.config.ts', "export default {\n  locales: ['en'],\n  sourceLocale 'en',\n};\n");
    expect(bin('check').stderr).toMatch(
      /^parla: Cannot load .*parla\.config\.ts:3: Unexpected token/,
    );
    put('parla.config.ts', 'export default {\n  locales: missing(),\n};\n');
    expect(bin('check').stderr).toMatch(
      /^parla: Cannot load .*parla\.config\.ts:2:12: missing is not defined\n$/,
    );
    put('parla.config.ts', "import './missing.ts';\n");
    expect(bin('check').stderr).toMatch(
      /^parla: Cannot load .*parla\.config\.ts: Cannot find module/,
    );
  });
});
