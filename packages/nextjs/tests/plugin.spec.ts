import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runBuild } from '@parlajs/compiler';
import {
  PHASE_DEVELOPMENT_SERVER as DEV,
  PHASE_PRODUCTION_BUILD as BUILD,
  PHASE_PRODUCTION_SERVER as SERVER,
} from 'next/constants.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withParla } from '../src/plugin.ts';

vi.mock(import('@parlajs/compiler'), { spy: true });

const tmp = fileURLToPath(new URL('../../../.tmp/nextjs-test', import.meta.url));
/** The app under test: a folder each, as a process builds one app once. */
const app = { count: 0, root: '' };

function put(file: string, content: string): void {
  const target = path.join(app.root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

const chunk = (): string => {
  const file = path.join(app.root, 'src/parla/messages/en/app.js');
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};

const configure = (phase: string, { base }: { base: string }): object => ({ phase, base });

describe(withParla, () => {
  beforeEach(() => {
    app.count += 1;
    app.root = path.join(tmp, `app-${app.count}`);
    rmSync(app.root, { recursive: true, force: true });
    // By path: a fixture under `.tmp/` resolves no workspace package by name.
    const icu = new URL('../../format-icu/src/index.ts', import.meta.url).href;
    put(
      'parla.config.ts',
      `import { icu } from '${icu}';
export default {
  locales: ['en'],
  namespaces: { app: { format: icu, path: 'locales/{locale}/app.json' } },
};
`,
    );
    put('locales/en/app.json', '{ "title": "First" }');
    vi.stubEnv('PARLA_NEXT_BUILT', undefined);
  });

  afterEach(() => {
    for (const { type, value } of vi.mocked(runBuild).mock.settledResults) {
      if (type === 'fulfilled') {
        value.close();
      }
    }
    vi.mocked(runBuild).mockClear();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('builds before it returns the config, and watches only in dev', async () => {
    const config = { poweredByHeader: false };
    await expect(withParla(config, { root: app.root })(BUILD, {})).resolves.toBe(config);
    expect(chunk()).toContain('First');
    expect(runBuild).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ watch: false }));
  });

  it('hands a config function its phase and context', async () => {
    const wrapped = withParla(configure, { root: app.root });
    await expect(wrapped(BUILD, { base: '/a' })).resolves.toStrictEqual({
      phase: BUILD,
      base: '/a',
    });
  });

  it('builds nothing for a production server, which may lack the catalogs', async () => {
    await withParla({}, { root: app.root })(SERVER, {});
    expect(runBuild).not.toHaveBeenCalled();
  });

  it('starts one watcher in dev, however often Next.js calls it', async () => {
    const wrapped = withParla({}, { root: app.root });
    await Promise.all([wrapped(DEV, {}), wrapped(DEV, {})]);
    await wrapped(DEV, {});
    expect(chunk()).toContain('First');
    expect(runBuild).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ watch: true }));
  });

  it('builds once for the processes a build starts', async () => {
    await withParla({}, { root: app.root })(BUILD, {});
    vi.resetModules();
    // As another process: no module state, the same environment.
    const child = await import('../src/plugin.ts');
    await child.withParla({}, { root: app.root })(BUILD, {});
    expect(runBuild).toHaveBeenCalledTimes(1);
  });

  it('fails a build on a catalog error, and only reports it in dev', async () => {
    const error = vi.spyOn(console, 'error').mockReturnValue();
    put('locales/en/app.json', '{ "title": "Broken {" }');
    const wrapped = withParla({}, { root: app.root });
    await expect(wrapped(BUILD, {})).rejects.toThrow('parla: catalog errors, see above');
    await expect(wrapped(DEV, {})).resolves.toStrictEqual({});
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('builds in the working directory by default, with the config file it is given', async () => {
    vi.mocked(runBuild).mockResolvedValue({ close: vi.fn<() => void>() });
    await withParla({}, { config: 'i18n.config.ts' })(BUILD, {});
    expect(runBuild).toHaveBeenCalledWith(
      expect.objectContaining({ cwd: process.cwd(), config: 'i18n.config.ts' }),
    );
  });

  it('names the compiler when it is not installed, but in production', async () => {
    vi.resetModules();
    vi.doMock(import('@parlajs/compiler'), () => {
      throw new Error('not found');
    });
    const plugin = await import('../src/plugin.ts');
    const wrapped = plugin.withParla({}, { root: app.root });
    await expect(wrapped(SERVER, {})).resolves.toStrictEqual({});
    await expect(wrapped(BUILD, {})).rejects.toThrow('parla: cannot load @parlajs/compiler');
    vi.doUnmock('@parlajs/compiler');
  });
});
