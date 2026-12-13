import type { Dirent } from 'node:fs';
import { glob, open, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { ResolvedConfig } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';

import { mentionedNamespaces, mentionsLoader } from './namespaces.ts';
import type { Scan } from './scan.ts';

/** What a namespace's sources read: keys, groups whose every key may be read, or anything. */
export interface Used {
  readonly keys: Set<string>;
  readonly prefixes: Set<string>;
  /** The files that read it in a way the scan cannot follow, so every key counts as read. */
  readonly escapes: Array<string>;
}

const SCANNED = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/;

/** Whether a file's first bytes hold a NUL, as an image's or a font's do, and no text's. */
async function isBinary(file: string): Promise<boolean> {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(new Uint8Array(8192), 0, 8192, 0);
    return buffer.subarray(0, bytesRead).includes(0);
  } finally {
    await handle.close();
  }
}

/** A file's usages, or for one the parser cannot read, the namespaces it mentions as escaped. */
async function scanFile(file: string, callees: ReadonlyArray<string>): Promise<Scan> {
  if (!SCANNED.test(file)) {
    // A file the parser cannot read, `.mdx` say, may name a namespace's module, or load any.
    const text = (await isBinary(file)) ? '' : await readFile(file, 'utf8');
    const reaches = mentionsLoader(text) ? [''] : [];
    const sites = { loads: [], reads: [] };
    return { usages: [], escaped: new Set(mentionedNamespaces(text)), reaches, sites };
  }
  const text = await readFile(file, 'utf8');
  // Loaded here: a config without `usage` never pays for the parser.
  const { scanUsages } = await import('./scan.ts');
  return scanUsages({ path: file, text }, new Set(callees));
}

const inside = (folder: string, file: string): boolean =>
  !path.relative(folder, file).startsWith('..');

/** Whether a folder a loader reaches may hold a namespace's module: one holds the other. */
function reachesNamespaces(
  folder: string,
  { file, root, outDir }: { file: string; root: string; outDir: string },
): boolean {
  if (folder === '') {
    return true;
  }
  // Root-relative, as Vite reads a glob's leading `/`.
  const dir = folder.startsWith('/')
    ? path.join(root, folder)
    : path.resolve(path.dirname(file), folder);
  const namespaces = path.join(outDir, 'namespaces');
  return inside(dir, namespaces) || inside(namespaces, dir);
}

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

/** Each namespace's usages in the files `usage` lists, and what kept the scan from reading them. */
export async function usedKeys(
  usage: NonNullable<ResolvedConfig['usage']>,
  { root, outDir, namespaces }: Pick<ResolvedConfig, 'root' | 'outDir' | 'namespaces'>,
): Promise<{ used: Map<string, Used>; diagnostics: Array<Diagnostic> }> {
  const used = new Map<string, Used>();
  const diagnostics: Array<Diagnostic> = [];
  const of = (namespace: string): Used => {
    let ns = used.get(namespace);
    if (!ns) {
      ns = { keys: new Set(), prefixes: new Set(), escapes: [] };
      used.set(namespace, ns);
    }
    return ns;
  };
  // The first file whose module path, built at run time, may load any namespace's.
  let anywhere: string | undefined;
  const files: Array<string> = [];
  for await (const entry of glob(usage.include, {
    cwd: root,
    exclude: excluder(root, usage.exclude),
    withFileTypes: true,
  })) {
    if (entry.isFile()) {
      files.push(path.resolve(root, entry.parentPath, entry.name));
    }
  }
  // Once, though two includes match it; by path, as a glob's order is the file system's and a diagnostic names the first.
  for (const file of [...new Set(files)].toSorted()) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time: a large app's files at once would run out of handles
    const { usages, escaped, reaches, unscanned } = await scanFile(file, usage.callees);
    if (unscanned) {
      const message = 'nested too deeply to scan, so what it names counts as read';
      diagnostics.push({ level: 'info', code: 'unscanned-file', file, message });
    }
    if (reaches.some((folder) => reachesNamespaces(folder, { file, root, outDir }))) {
      anywhere ??= file;
    }
    for (const { namespace, key, prefix } of usages) {
      of(namespace)[prefix ? 'prefixes' : 'keys'].add(key);
    }
    for (const namespace of escaped) {
      of(namespace).escapes.push(file);
    }
  }
  if (anywhere !== undefined) {
    // A namespace no source names may be loaded too.
    for (const { name } of namespaces) {
      of(name);
    }
    for (const { escapes } of used.values()) {
      if (!escapes.includes(anywhere)) {
        escapes.unshift(anywhere);
      }
    }
  }
  return { used, diagnostics };
}

/** Whether a key is read: itself, a member of it, or a group read by a key chosen at run time. */
export function readsOf(used: Used | undefined): (key: string) => boolean {
  if (!used) {
    return () => false;
  }
  // The keys a read such as `t.ns.title.bind(…)` reaches below: `title`.
  const parents = new Set<string>();
  for (const key of used.keys) {
    for (let dot = key.indexOf('.'); dot !== -1; dot = key.indexOf('.', dot + 1)) {
      parents.add(key.slice(0, dot));
    }
  }
  const prefixes = [...used.prefixes];
  return (key) =>
    used.keys.has(key) ||
    parents.has(key) ||
    prefixes.some((prefix) => prefix === '' || key === prefix || key.startsWith(`${prefix}.`));
}
