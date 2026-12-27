#!/usr/bin/env node
/**
 * @file Runs the adapters' and the usage scan's tests, and `lib-check`, with each peer at the
 * lowest version its range allows, in a copy of the repo under `.tmp/`: the checkout's own
 * install stays as it is.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const repo = path.join(import.meta.dirname, '..');
const copy = path.join(repo, '.tmp', 'peer-floors');

/** A package's peer, the packages its tests need at the same version, and the tests to run. */
interface Floor {
  readonly pkg: string;
  readonly peer: string;
  readonly companions?: ReadonlyArray<string>;
  readonly tests: ReadonlyArray<string>;
}

// The compiler's peers are its template parsers, which its usage scan imports.
const SCAN = ['packages/compiler/tests/templates.spec.ts', 'packages/compiler/tests/usage.spec.ts'];

const FLOORS: ReadonlyArray<Floor> = [
  {
    pkg: 'react',
    peer: 'react',
    companions: ['react-dom', '@types/react', '@types/react-dom'],
    tests: ['packages/react'],
  },
  { pkg: 'solid', peer: 'solid-js', companions: ['@solidjs/web'], tests: ['packages/solid'] },
  { pkg: 'svelte', peer: 'svelte', tests: ['packages/svelte'] },
  { pkg: 'vue', peer: 'vue', tests: ['packages/vue'] },
  { pkg: 'compiler', peer: 'svelte', tests: SCAN },
  { pkg: 'compiler', peer: 'vue', tests: SCAN },
  { pkg: 'compiler', peer: 'astro', tests: SCAN },
  { pkg: 'x18n-plugin-parla', peer: '@x18n/core', tests: ['packages/x18n-plugin-parla'] },
];

const pnpm = (args: ReadonlyArray<string>): void => {
  const { status } = spawnSync('pnpm', args, {
    cwd: copy,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (status !== 0) {
    process.exit(status ?? 1);
  }
};

rmSync(copy, { recursive: true, force: true });
const files = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  {
    cwd: repo,
    encoding: 'utf8',
  },
)
  .split('\0')
  // a tracked file deleted but not staged is still listed
  .filter((file) => file && existsSync(path.join(repo, file)));
for (const file of files) {
  mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
  cpSync(path.join(repo, file), path.join(copy, file));
}

for (const { pkg: name, peer, companions = [] } of FLOORS) {
  const file = path.join(copy, 'packages', name, 'package.json');
  const pkg = JSON.parse(readFileSync(file, 'utf8')) as {
    peerDependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  // The lowest of `^x.y.z || …` is its first.
  const floor = /^\^(?<version>\d+\.\d+\.\d+)(?: \|\||$)/.exec(pkg.peerDependencies[peer] ?? '')
    ?.groups?.['version'];
  if (!floor) {
    throw new Error(`peer-floors: ${name}'s ${peer} range does not begin with ^x.y.z`);
  }
  for (const dependency of [peer, ...companions]) {
    pkg.devDependencies[dependency] = floor;
  }
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`peer-floors: ${name} on ${peer} ${floor}`);
}

pnpm(['install', '--no-frozen-lockfile', '--ignore-scripts']);
pnpm(['run', 'build:packages']);
pnpm(['exec', 'vitest', '--run', ...new Set(FLOORS.flatMap(({ tests }) => tests))]);
pnpm(['run', 'lint:lib-check']);
