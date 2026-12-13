import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

// A package's name, where an app's own module is relative or behind an alias: `#`, `~`, `@/`, `$lib`.
const PACKAGE = /^(?:@[\da-z][\w.-]*\/)?[\da-z][\w.-]*(?=\/|$)/;

/** Real package folders to whether they or a dependency may be Parla's. */
const closures = new Map<string, boolean>();
/** `folder\0name` to whether the package a module there imports holds no Parla instance. */
const verdicts = new Map<string, boolean>();

/** The real folder Node finds a package in from `dir`, if it finds one. */
function locate(name: string, dir: string): string | undefined {
  for (let at = dir; ; at = path.dirname(at)) {
    try {
      return path.dirname(realpathSync(path.join(at, 'node_modules', name, 'package.json')));
    } catch {
      // Not installed here: Node looks one folder up.
    }
    if (path.dirname(at) === at) {
      return undefined;
    }
  }
}

// A package linked from a workspace may be the app's own, Parla instance and all.
const installed = (dir: string): boolean => dir.split(path.sep).includes('node_modules');

/** A package's dependencies, or undefined where its manifest cannot be read. */
function dependencies(dir: string): Array<string> | undefined {
  try {
    const manifest = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as Record<
      string,
      Record<string, string> | undefined
    >;
    const fields = ['dependencies', 'peerDependencies', 'optionalDependencies'] as const;
    return fields.flatMap((field) => Object.keys(manifest[field] ?? {}));
  } catch {
    return undefined;
  }
}

/** Whether an installed package, or any it depends on, may be or hold Parla's. */
function mayHoldParla(start: string): boolean {
  const seen = new Set([start]);
  const stack = [start];
  for (let dir = stack.pop(); dir !== undefined; dir = stack.pop()) {
    const known = closures.get(dir);
    const names = known === false ? [] : dependencies(dir);
    if (known === true || !installed(dir) || names === undefined) {
      closures.set(start, true);
      return true;
    }
    for (const name of names) {
      if (name.startsWith('@parlajs/')) {
        closures.set(start, true);
        return true;
      }
      // Not installed, so nothing loads it.
      const next = locate(name, dir);
      if (next !== undefined && !seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  // None of them reaches Parla, so neither does any one of them.
  for (const dir of seen) {
    closures.set(dir, false);
  }
  return false;
}

/**
 * Whether what `file` imports from `source` holds no Parla instance: a package Node finds in
 * `node_modules` that depends on no `@parlajs/` package. One it cannot find, an alias say, may.
 */
export function isForeign(source: string, file: string): boolean {
  const name = PACKAGE.exec(source)?.[0];
  if (name === undefined || name.startsWith('@parlajs/')) {
    return false;
  }
  const from = path.dirname(path.resolve(file));
  const key = `${from}\0${name}`;
  let verdict = verdicts.get(key);
  if (verdict === undefined) {
    const dir = locate(name, from);
    verdict = dir !== undefined && !mayHoldParla(dir);
    verdicts.set(key, verdict);
  }
  return verdict;
}
