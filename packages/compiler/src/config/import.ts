import { statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import type { ResolveHookSync } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { ConfigError } from './config.ts';
import type { ParlaConfig, ResolvedConfig } from './config.ts';
import { inConfigRoot, matchesPattern } from './pattern.ts';

/** The modules each config imported from its own folder, at its last load. */
const imported = new Map<string, ReadonlyArray<string>>();

interface Importing {
  readonly root: string;
  readonly imports: Set<string>;
}

/** Each config import under way or done, by its URL's query. */
const importing = new Map<string, Importing>();
/** A number per config file, so two configs never share a query. */
const ids = new Map<string, number>();
let hooked = false;

const isInside = (dir: string, file: string): boolean =>
  file.startsWith(dir + path.sep) && !file.includes(`${path.sep}node_modules${path.sep}`);

/** A resolve hook that carries a config's query to what it imports from its own folder. */
export function carrying(configs: ReadonlyMap<string, Importing>): ResolveHookSync {
  return (specifier, context, nextResolve) => {
    const result = nextResolve(specifier, context);
    const from = context.parentURL ?? '';
    const query = from.slice(from.indexOf('?'));
    const config = from.includes('?') ? configs.get(query) : undefined;
    if (!config || !result.url.startsWith('file:') || result.url.includes('?')) {
      return result;
    }
    const file = fileURLToPath(result.url);
    if (!isInside(config.root, file)) {
      return result;
    }
    config.imports.add(file);
    return { ...result, url: result.url + query };
  };
}

/** Node would keep what a config imports cached, however its own URL changes. */
function reloadImports(): void {
  if (!hooked) {
    hooked = true;
    registerHooks({ resolve: carrying(importing) });
  }
}

const mtimeOf = (file: string): bigint =>
  statSync(file, { bigint: true, throwIfNoEntry: false })?.mtimeNs ?? 0n;

/** One config at a time: `fromPattern` reads its folder from the import under way. */
export async function importConfig(
  file: string,
  imports: ReadonlyArray<string> = imported.get(file) ?? [],
): Promise<{ config: ParlaConfig; imports: Array<string> }> {
  reloadImports();
  // Both bust Node's module cache, so a watcher sees an edited config or an edited module it imports.
  let stamp = statSync(file, { bigint: true }).mtimeNs;
  for (const dependency of imports) {
    const edited = mtimeOf(dependency);
    stamp = edited > stamp ? edited : stamp;
  }
  const id = ids.get(file) ?? ids.size;
  ids.set(file, id);
  const query = `?t=${stamp}&c=${id}`;
  const url = pathToFileURL(file).href + query;
  // The same query is the same module, cached: it resolves nothing again.
  const entry = importing.get(query) ?? { root: path.dirname(file), imports: new Set<string>() };
  importing.set(query, entry);
  let mod: unknown;
  try {
    mod = await inConfigRoot(entry.root, async (): Promise<unknown> => import(url));
  } catch (error) {
    const { message, stack = '' } = error as Error;
    // Only the stack tells where, a syntax error's included.
    const [position = ''] = /^(?::\d+)+/.exec(stack.split(url)[1] ?? '') ?? [];
    // A format package `parla init` named but nobody installed yet.
    const missing = /^Cannot find package '(?<name>[^']+)'/.exec(message)?.groups?.['name'];
    const hint = missing ? `: install ${missing} as a devDependency` : '';
    throw new ConfigError(`Cannot load ${file}${position}: ${message}${hint}`);
  }
  const config = (mod as { default?: unknown }).default;
  if (typeof config !== 'object' || config === null) {
    throw new ConfigError(`${file} must \`export default defineConfig({ … })\``);
  }
  imported.set(file, [...entry.imports]);
  return { config, imports: [...entry.imports] };
}

/** What a watcher of this load follows: the config, its imports, its catalogs and its patterns. */
export function watching(
  file: string,
  {
    catalogs,
    imports,
    patterns,
  }: {
    catalogs: ReadonlyArray<string>;
    imports: ReadonlyArray<string>;
    patterns: ReadonlyArray<string>;
  },
): Pick<ResolvedConfig, 'watchFiles' | 'watches'> {
  const watchFiles = [file, ...imports, ...catalogs];
  return {
    watchFiles,
    watches: (f) => watchFiles.includes(f) || patterns.some((p) => matchesPattern(p, f)),
  };
}
