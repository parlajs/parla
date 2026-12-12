import { glob, open, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { ResolvedConfig } from '../config/config.ts';

import { mentionedNamespaces, mentionsLoader } from './namespaces.ts';
import type { Scan } from './scan.ts';

/** What a namespace's sources read: keys, groups whose every key may be read, or anything. */
export interface Used {
  readonly keys: Set<string>;
  readonly prefixes: Set<string>;
  /** The files that read it in a way the scan cannot follow: pruning keeps every key. */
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

// A file's scan by its text and hooks: builds in one process, as `vite build --watch`, parse what changed.
const scanned = new Map<string, { readonly text: string; readonly scan: Scan }>();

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
  const key = `${callees.join(',')}\0${text}`;
  let hit = scanned.get(file);
  if (hit?.text !== key) {
    hit = { text: key, scan: scanUsages({ path: file, text }, new Set(callees)) };
    scanned.set(file, hit);
  }
  return hit.scan;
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

/** Each namespace's usages in the files `usage` lists. */
export async function usedKeys(
  usage: NonNullable<ResolvedConfig['usage']>,
  { root, outDir, namespaces }: Pick<ResolvedConfig, 'root' | 'outDir' | 'namespaces'>,
): Promise<Map<string, Used>> {
  const used = new Map<string, Used>();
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
    exclude: ['**/node_modules/**', ...usage.exclude],
    withFileTypes: true,
  })) {
    if (entry.isFile()) {
      files.push(path.resolve(root, entry.parentPath, entry.name));
    }
  }
  // By path, as a glob's order is the file system's and a diagnostic names the first.
  for (const file of files.toSorted()) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time: a large app's files at once would run out of handles
    const { usages, escaped, reaches } = await scanFile(file, usage.callees);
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
  return used;
}

const parents = new WeakMap<Used, { readonly size: number; readonly keys: Set<string> }>();

/** The keys a read such as `t.ns.title.bind(…)` reaches below: `title`. */
function parentsOf(used: Used): Set<string> {
  const cached = parents.get(used);
  if (cached?.size === used.keys.size) {
    return cached.keys;
  }
  const keys = new Set<string>();
  for (const key of used.keys) {
    for (let dot = key.indexOf('.'); dot !== -1; dot = key.indexOf('.', dot + 1)) {
      keys.add(key.slice(0, dot));
    }
  }
  parents.set(used, { size: used.keys.size, keys });
  return keys;
}

/** Whether a key is read: itself, a member of it, or a group read by a key chosen at run time. */
export function isUsed(used: Used | undefined, key: string): boolean {
  if (!used) {
    return false;
  }
  if (used.keys.has(key) || used.prefixes.has('') || parentsOf(used).has(key)) {
    return true;
  }
  return [...used.prefixes].some((prefix) => key === prefix || key.startsWith(`${prefix}.`));
}

/** Whether a build may leave out a key: never for a namespace no scan followed whole. */
export const prunable = (used: Used | undefined, key: string): boolean =>
  used?.escapes.length === 0 && !isUsed(used, key);
