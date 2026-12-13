import { chmodSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it } from 'vitest';

import { sourceFiles } from '../src/usage/sources.ts';

const dir = fileURLToPath(new URL('../../../.tmp/sources-test', import.meta.url));

function put(file: string): void {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), '');
}

/** A symbolic link at `file` to `target`; a junction, Windows' link to a folder, takes no privilege. */
function link(target: string, file: string, type: 'file' | 'junction'): void {
  symlinkSync(path.join(dir, target), path.join(dir, file), type);
}

/** The files the globs list, relative to the fixture, sorted. */
async function listed(include: Array<string>, exclude: Array<string> = []): Promise<Array<string>> {
  const files = await sourceFiles({ include, exclude }, dir);
  return files.map((file) => path.relative(dir, file).replaceAll(path.sep, '/')).toSorted();
}

const ALL = ['src/App.ts', 'src/B.ts', 'src/shared/deep/C.ts'];

describe(sourceFiles, () => {
  beforeEach(() => {
    rmSync(dir, { recursive: true, force: true });
    for (const file of [
      'src/App.ts',
      'linked/B.ts',
      'shared/deep/C.ts',
      'src/node_modules/x/D.ts',
    ]) {
      put(file);
    }
    link('linked/B.ts', 'src/B.ts', 'file');
    link('shared', 'src/shared', 'junction');
  });

  it('follows links with any glob, relative or absolute', async () => {
    const globs = [
      ['src/*.ts', 'src/*/*/*.ts'],
      ['./src/**/*.ts'],
      [path.join(dir, 'src/**/*.ts')],
      ['../sources-test/src/**/*.ts'],
      ALL,
    ];
    const found = await Promise.all(globs.map(async (include) => [include, await listed(include)]));
    expect(found).toStrictEqual(globs.map((include) => [include, ALL]));
  });

  it('walks a folder linked twice by each path, ends a loop, and excludes a folder by name', async () => {
    link('shared', 'src/again', 'junction');
    link('shared', 'shared/deep/loop', 'junction');
    await expect(listed(['src/**/*.ts'], ['src/shared/**'])).resolves.toStrictEqual([
      'src/App.ts',
      'src/B.ts',
      'src/again/deep/C.ts',
    ]);
    await expect(listed(['src/**/*.ts'], ['src/shared', 'src/again'])).resolves.toStrictEqual([
      'src/App.ts',
      'src/B.ts',
    ]);
    await expect(listed(['src/B.ts'], ['src/B.ts'])).resolves.toStrictEqual([]);
  });

  it('skips node_modules, a broken link, an unreadable folder and a missing one', async () => {
    link('missing.ts', 'src/Broken.ts', 'file');
    put('shared/locked/E.ts');
    const locked = path.join(dir, 'shared/locked');
    chmodSync(locked, 0o000);
    try {
      await expect(listed(['src/**/*.ts', 'missing/**'])).resolves.toStrictEqual(ALL);
    } finally {
      chmodSync(locked, 0o755);
    }
  });
});
