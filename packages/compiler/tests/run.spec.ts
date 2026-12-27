import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runBuild } from '../src/run.ts';

import { configModule } from './fixture-config.ts';

const cwd = fileURLToPath(new URL('../../../.tmp/run-test', import.meta.url));
const CONFIG = configModule({
  locales: ['en'],
  namespaces: { app: { format: 'icu', path: 'locales/{locale}/app.json' } },
});
const logger = { error: vi.fn<Console['error']>(), warn: vi.fn<Console['warn']>() };
const open = new Set<() => void>();

function put(file: string, content: unknown): void {
  const target = path.join(cwd, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content));
}

const chunk = (): string => readFileSync(path.join(cwd, 'src/parla/messages/en/app.js'), 'utf8');

async function run(watch: boolean): Promise<() => void> {
  const { close } = await runBuild({ cwd, watch, logger });
  open.add(close);
  return close;
}

/** Writes until the watcher has seen it: one may start late. */
async function until(file: string, content: unknown, check: () => void): Promise<void> {
  await vi.waitFor(
    () => {
      put(file, content);
      check();
    },
    { timeout: 5000, interval: 100 },
  );
}

describe(runBuild, () => {
  beforeEach(() => {
    rmSync(cwd, { recursive: true, force: true });
    put('parla.config.ts', CONFIG);
    put('locales/en/app.json', { title: 'First' });
    vi.clearAllMocks();
  });

  afterEach(() => {
    for (const close of open) {
      close();
    }
    open.clear();
  });

  it('builds, and rejects on a catalog error it logged', async () => {
    const close = await run(false);
    expect(chunk()).toContain('First');
    expect(close).not.toThrow();

    put('locales/en/app.json', { title: 'Broken {' });
    await expect(run(false)).rejects.toThrow('parla: catalog errors, see above');
    expect(logger.error.mock.calls).toStrictEqual([
      [expect.stringMatching(/^\[parla\] error .*app › en › title/)],
    ]);
  });

  it('logs a catalog error while watching, and recovers', async () => {
    put('locales/en/app.json', { title: 'Broken {' });
    await run(true);
    expect(logger.error).toHaveBeenCalledTimes(1);
    await until('locales/en/app.json', { title: 'Second' }, () => {
      expect(chunk()).toContain('Second');
    });
  });

  it('logs a config that breaks while watching, and recovers', async () => {
    await run(true);
    await until('parla.config.ts', 'export default 1;', () => {
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringMatching(/^parla: .* must `export default/),
      );
    });
    put('parla.config.ts', CONFIG);
    await until('locales/en/app.json', { title: 'Second' }, () => {
      expect(chunk()).toContain('Second');
    });
  });
});
