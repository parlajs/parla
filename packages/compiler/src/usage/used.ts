import { glob, open, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { ResolvedConfig } from '../config/config.ts';

import { loaderAt, mentionedNamespaces } from './namespaces.ts';
import type { Scan } from './scan.ts';

/** Where a source reads a namespace in a way the scan cannot follow. */
interface Escape {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

/** What a namespace's sources read: keys, groups whose every key may be read, or anything. */
export interface Used {
  readonly keys: Set<string>;
  readonly prefixes: Set<string>;
  /** Where it is read in a way the scan cannot follow, the first per file: pruning keeps every key. */
  readonly escapes: Array<Escape>;
}

/** A 1-based line and column, as editors count. */
function escapeAt(file: { path: string; text: string }, offset: number): Escape {
  const before = file.text.slice(0, offset);
  const line = before.split('\n').length;
  return { file: file.path, line, column: offset - before.lastIndexOf('\n') };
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
async function scanFile(
  file: string,
  callees: ReadonlyArray<string>,
): Promise<{ scan: Scan; text: string }> {
  if (!SCANNED.test(file)) {
    // A file the parser cannot read, `.mdx` say, may name a namespace's module, or load any.
    const text = (await isBinary(file)) ? '' : await readFile(file, 'utf8');
    const at = loaderAt(text);
    const reaches = at === undefined ? [] : [{ folder: '', at }];
    const sites = { loads: [], reads: [] };
    return { scan: { usages: [], escaped: mentionedNamespaces(text), reaches, sites }, text };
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
  return { scan: hit.scan, text };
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
  { root, outDir }: Pick<ResolvedConfig, 'root' | 'outDir'>,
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
  // A module path built at run time that may load any namespace's.
  let anywhere: Escape | undefined;
  const entries = glob(usage.include, {
    cwd: root,
    exclude: ['**/node_modules/**', ...usage.exclude],
    withFileTypes: true,
  });
  for await (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    const file = path.resolve(root, entry.parentPath, entry.name);
    const { scan, text } = await scanFile(file, usage.callees);
    const reach = scan.reaches.find(({ folder }) =>
      reachesNamespaces(folder, { file, root, outDir }),
    );
    anywhere ??= reach && escapeAt({ path: file, text }, reach.at);
    for (const { namespace, key, prefix } of scan.usages) {
      of(namespace)[prefix ? 'prefixes' : 'keys'].add(key);
    }
    for (const [namespace, at] of scan.escaped) {
      of(namespace).escapes.push(escapeAt({ path: file, text }, at));
    }
  }
  for (const ns of used.values()) {
    // By path, as a glob's order is the file system's.
    ns.escapes.sort((one, other) => (one.file < other.file ? -1 : 1));
    if (anywhere) {
      ns.escapes.unshift(anywhere);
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
