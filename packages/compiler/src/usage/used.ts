import { open, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { ResolvedConfig } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';

import { mentionedNamespaces, mentionsLoader } from './namespaces.ts';
import type { Scan } from './scan.ts';
import { inside, sourceFiles } from './sources.ts';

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

/** Each namespace's usages in the files `usage` lists, and what kept the scan from reading them. */
export async function usedKeys(
  usage: NonNullable<ResolvedConfig['usage']>,
  {
    root,
    outDir,
    namespaces,
    configFile,
  }: Pick<ResolvedConfig, 'root' | 'outDir' | 'namespaces' | 'configFile'>,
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
  const { files, unmatched } = await sourceFiles(usage, root);
  if (usage.include.length === 0) {
    const message = 'usage.include lists no glob, so no source is read';
    diagnostics.push({ level: 'warning', code: 'empty-include', file: configFile, message });
  }
  for (const pattern of unmatched) {
    const message = `usage.include's "${pattern}" matches no file`;
    diagnostics.push({ level: 'warning', code: 'empty-include', file: configFile, message });
  }
  for (const file of files) {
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
