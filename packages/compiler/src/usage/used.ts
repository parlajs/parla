import { open, readFile } from 'node:fs/promises';

import type { ResolvedConfig } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';

import { missingParser } from './parsers/missing.ts';
import type { Framework } from './parsers/missing.ts';
import { reachesNamespaces } from './reach.ts';
import type { Scan } from './scan.ts';
import { sourceFiles } from './sources.ts';

/** What a namespace's sources read: keys, groups whose every key may be read, or anything. */
export interface Used {
  readonly keys: Set<string>;
  readonly prefixes: Set<string>;
  /** The files that read it in a way the scan cannot follow, so every key counts as read. */
  readonly escapes: Array<string>;
}

const PARSED = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/;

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

/** Why the scan read less of a file: `missing` holds the frameworks already named. */
function unscanned(
  { unscanned: nested, missing: framework }: Scan,
  { file, missing }: { file: string; missing: Set<Framework> },
): Array<Diagnostic> {
  if (nested) {
    const message = 'nested too deeply to scan, so what it names counts as read';
    return [{ level: 'info', code: 'unscanned-file', file, message }];
  }
  if (!framework || missing.has(framework)) {
    return [];
  }
  missing.add(framework);
  return [{ level: 'warning', code: 'missing-parser', file, message: missingParser(framework) }];
}

/** The namespaces a file's hooks list and never read. */
function unusedNamespaces(
  { unread }: Scan,
  { file, text }: { file: string; text: string },
): Array<Diagnostic> {
  return unread.map(({ namespace, range }) => {
    const before = text.slice(0, range.start).split('\n');
    return {
      level: 'warning',
      code: 'unused-namespace',
      namespace,
      file,
      line: before.length,
      column: (before.at(-1) ?? '').length + 1,
      message: 'listed here, but its `t` never reads it',
    };
  });
}

/** A file's usages, or for one the parser cannot read, the namespaces it mentions as escaped. */
async function scanFile(
  file: string,
  callees: ReadonlyArray<string>,
): Promise<{ text: string; scan: Scan }> {
  const text = !PARSED.test(file) && (await isBinary(file)) ? '' : await readFile(file, 'utf8');
  // Loaded here: a config without `usage` never pays for the parser.
  const { scanUsages } = await import('./scan.ts');
  return { text, scan: await scanUsages({ path: file, text }, new Set(callees)) };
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
  const empty =
    usage.include.length === 0
      ? ['usage.include lists no glob, so no source is read']
      : unmatched.map((pattern) => `usage.include's "${pattern}" matches no file`);
  for (const message of empty) {
    diagnostics.push({ level: 'warning', code: 'empty-include', file: configFile, message });
  }
  const missing = new Set<Framework>();
  for (const file of files) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time: a large app's files at once would run out of handles
    const { text, scan } = await scanFile(file, usage.callees);
    const { usages, escaped, reaches } = scan;
    diagnostics.push(
      ...unscanned(scan, { file, missing }),
      ...unusedNamespaces(scan, { file, text }),
    );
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
