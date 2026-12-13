import type { Dirent } from 'node:fs';
import { glob } from 'node:fs/promises';
import path from 'node:path';

import type { ResolvedConfig } from '../config/config.ts';

export const inside = (folder: string, file: string): boolean =>
  !path.relative(folder, file).startsWith('..');

// The root joined to a glob is read as one, so a `[` in it would be a class.
const literal = (folder: string): string => folder.replaceAll(/[*?[\]{}()]/g, '[$&]');

// As Node's own `exclude` matches, where the file system ignores case.
const NOCASE = ['darwin', 'win32'].includes(process.platform);
const fold = (text: string): string => (NOCASE ? text.toLowerCase() : text);

/**
 * Whether `exclude` leaves an entry out, or a folder it lies in below the root's own: a glob led by
 * `**` wherever an include reaches, others below the root.
 */
function excluder(root: string, exclude: ReadonlyArray<string>): (entry: Dirent) => boolean {
  // `src/gen/` names the folder, though as a glob it matches no path.
  const globs = ['**/node_modules', ...exclude].map((pattern) => fold(pattern.replace(/\/+$/, '')));
  const anchored = globs
    .filter((pattern) => !pattern.startsWith('**/'))
    .map((pattern) =>
      path.isAbsolute(pattern) ? pattern : fold(path.join(literal(root), pattern)),
    );
  // Matched against each tail below the root's folders, as `**` passes no `.tmp`.
  const anywhere = globs
    .filter((pattern) => pattern.startsWith('**/'))
    .map((pattern) => pattern.slice(3));
  const matches = (file: string): boolean => {
    const below = fold(path.relative(root, file))
      .split(path.sep)
      .filter((segment) => segment !== '..');
    const tails = below.map((_, at) => below.slice(at).join(path.sep));
    return (
      anchored.some((pattern) => path.matchesGlob(fold(file), pattern)) ||
      anywhere.some((pattern) => tails.some((tail) => path.matchesGlob(tail, pattern)))
    );
  };
  const folders = new Map<string, boolean>();
  const excluded = (file: string): boolean => {
    // Node checks no folder a pattern's literal segments name, as `deep` in `src/gen/deep/**`.
    const dir = path.dirname(file);
    let out = folders.get(dir);
    if (out === undefined) {
      out = !inside(dir, root) && excluded(dir);
      folders.set(dir, out);
    }
    return out || matches(file);
  };
  return ({ parentPath, name }) => excluded(path.resolve(root, parentPath, name));
}

/** The files `include` lists, past `exclude`, by path, and the globs that match none. */
export async function sourceFiles(
  { include, exclude }: Pick<NonNullable<ResolvedConfig['usage']>, 'include' | 'exclude'>,
  root: string,
): Promise<{ files: Array<string>; unmatched: Array<string> }> {
  const excluded = excluder(root, exclude);
  // Once, though two includes match it: a glob's order is the file system's.
  const files = new Set<string>();
  const unmatched: Array<string> = [];
  for (const pattern of include) {
    const found = new Set<string>();
    // oxlint-disable-next-line no-await-in-loop -- one glob at a time, to tell which matches nothing
    for await (const entry of glob(pattern, {
      cwd: root,
      exclude: excluded,
      withFileTypes: true,
    })) {
      if (entry.isFile()) {
        found.add(path.resolve(root, entry.parentPath, entry.name));
      }
    }
    if (found.size === 0) {
      unmatched.push(pattern);
    }
    for (const file of found) {
      files.add(file);
    }
  }
  return { files: [...files].toSorted(), unmatched };
}
