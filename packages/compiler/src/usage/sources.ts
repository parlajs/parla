import type { Dirent } from 'node:fs';
import { glob } from 'node:fs/promises';
import path from 'node:path';

import type { ResolvedConfig } from '../config/config.ts';

import { inside } from './reach.ts';

// The root joined to a glob is read as one, so a `[` in it would be a class.
const literal = (folder: string): string => folder.replaceAll(/[*?[\]{}()]/g, '[$&]');

// As Node's own `exclude` matches, where the file system ignores case.
const NOCASE = ['darwin', 'win32'].includes(process.platform);
const fold = (text: string): string => (NOCASE ? text.toLowerCase() : text);

// Variants per glob call.
const VARIANTS = 64;

/** A glob with each `{a,b}` written out, as a variant's dot reaches only a segment's start. */
function expand(pattern: string): Array<string> {
  let open = -1;
  let depth = 0;
  const commas: Array<number> = [];
  for (let i = 0; i < pattern.length; i += 1) {
    const c = pattern[i];
    if (c === '\\') {
      i += 1;
    } else if (c === '[') {
      // A class, `[{]` say, holds no brace.
      const close = pattern.indexOf(']', i + 2);
      i = close === -1 ? i : close;
    } else if (c === '{') {
      open = depth === 0 ? i : open;
      depth += 1;
    } else if (c === ',' && depth === 1) {
      commas.push(i);
    } else if (c === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && commas.length > 0) {
        const cuts = [open, ...commas, i];
        const [head, tail] = [pattern.slice(0, open), pattern.slice(i + 1)];
        return cuts
          .slice(1)
          .flatMap((cut, k) => expand(`${head}${pattern.slice((cuts[k] ?? 0) + 1, cut)}${tail}`));
      }
      commas.length = depth === 0 ? 0 : commas.length;
    }
  }
  return [pattern];
}

/** A segment's variants: Node's glob gives a wildcard no dot entry, which a literal `.` reaches. */
function dotted(segment: string, last: boolean): Array<string> {
  if (segment === '**') {
    return last ? ['**', '**/.*/**', '**/.*'] : ['**', '**/.*/**'];
  }
  if (segment.startsWith('*')) {
    return [segment, `.${segment}`];
  }
  return segment.startsWith('?') ? [segment, `.${segment.slice(1)}`] : [segment];
}

/** A glob, and its variants that also match entries whose names start with a dot. */
function withDots(pattern: string): Array<string> {
  return expand(pattern).flatMap((alternative) => {
    const segments = alternative.split('/');
    let variants = [''];
    for (const [i, segment] of segments.entries()) {
      const options = dotted(segment, i === segments.length - 1);
      variants = variants.flatMap((head) =>
        options.map((option) => (i === 0 ? option : `${head}/${option}`)),
      );
    }
    return variants;
  });
}

// `path.matchesGlob` gives a wildcard no dot entry either, so a leading dot is read as a letter.
const LEADING_DOT = /(?<=^|[\\/])\.(?!\.?(?:[\\/]|$))/g;
const undotted = (text: string): string => text.replaceAll(LEADING_DOT, '\uE000');

/**
 * Whether `exclude` leaves an entry out, or a folder it lies in below the root's own: a glob led by
 * `**` wherever an include reaches, others below the root.
 */
function excluder(root: string, exclude: ReadonlyArray<string>): (entry: Dirent) => boolean {
  // `src/gen/` names the folder, though as a glob it matches no path.
  const globs = ['**/node_modules', '**/.git', ...exclude].map((pattern) =>
    fold(pattern.replace(/\/+$/, '')),
  );
  const anchored = globs
    .filter((pattern) => !pattern.startsWith('**/'))
    .flatMap((pattern) =>
      expand(path.isAbsolute(pattern) ? pattern : fold(path.join(literal(root), pattern))),
    )
    .map((pattern) => undotted(pattern));
  // Matched against each tail below the root's folders, as `**` passes no `.tmp`.
  const anywhere = globs
    .filter((pattern) => pattern.startsWith('**/'))
    .flatMap((pattern) => expand(pattern.slice(3)))
    .map((pattern) => undotted(pattern));
  const matches = (file: string): boolean => {
    const below = undotted(fold(path.relative(root, file)))
      .split(path.sep)
      .filter((segment) => segment !== '..');
    const tails = below.map((_, at) => below.slice(at).join(path.sep));
    return (
      anchored.some((pattern) => path.matchesGlob(undotted(fold(file)), pattern)) ||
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
    const variants = withDots(pattern);
    let matched = false;
    for (let at = 0; at < variants.length; at += VARIANTS) {
      // oxlint-disable-next-line no-await-in-loop -- one glob at a time, to tell which matches nothing
      for await (const entry of glob(variants.slice(at, at + VARIANTS), {
        cwd: root,
        exclude: excluded,
        withFileTypes: true,
      })) {
        if (entry.isFile()) {
          matched = true;
          files.add(path.resolve(root, entry.parentPath, entry.name));
        }
      }
    }
    if (!matched) {
      unmatched.push(pattern);
    }
  }
  return { files: [...files].toSorted(), unmatched };
}
