import type { FormatAdapter, ResolvedConfig } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';
import { readsOf } from '../usage/used.ts';
import type { Used } from '../usage/used.ts';

import { buildNamespace } from './namespace.ts';
import type { Output } from './namespace.ts';
import { placeDiagnostics } from './positions.ts';
import { readText } from './read.ts';
import type { CatalogText } from './read.ts';

/** A namespace's output, and all it was built from. */
interface Kept {
  readonly settings: string;
  readonly adapter: FormatAdapter;
  readonly texts: ReadonlyArray<CatalogText>;
  readonly diagnostics: ReadonlyArray<Diagnostic>;
  readonly files: ReadonlyMap<string, string>;
  /** The source locale's keys. */
  readonly keys: ReadonlyArray<string>;
}

// Per config file, its last build: a watcher's rebuild compiles only the namespaces that changed.
const builds = new Map<string, Map<string, Kept>>();

/** The keys no source reads, as `unused-key` warnings. */
function unusedKeys(
  built: Kept,
  { ns, used, file, locale }: { ns: string; used: Used | undefined; file: string; locale: string },
): Array<Diagnostic> {
  const read = readsOf(used);
  // A namespace read where the scan cannot follow may read any key.
  return built.keys
    .filter((key) => !used?.escapes.length && !read(key))
    .map((key) => ({
      level: 'warning',
      code: 'unused-key',
      namespace: ns,
      locale,
      file,
      key,
      message: 'no source in usage reads it',
    }));
}

/** The files that read the namespace where the scan cannot follow. */
function unfollowed(ns: string, used: Used | undefined): Array<Diagnostic> {
  const [file, ...more] = used?.escapes ?? [];
  if (file === undefined) {
    return [];
  }
  const also =
    more.length > 0 ? `, and ${more.length} more file${more.length === 1 ? '' : 's'}` : '';
  return [
    {
      level: 'info',
      code: 'unfollowed-read',
      namespace: ns,
      file,
      message: `read where the scan cannot follow${also}, so every key counts as read`,
    },
  ];
}

/**
 * Every namespace's output, the last build's where nothing the namespace reads has changed. With
 * `used`, unused keys warn.
 */
export function buildNamespaces(
  config: ResolvedConfig,
  { out, used, gaps }: { out: Output; used: ReadonlyMap<string, Used> | undefined; gaps: boolean },
): void {
  // Whatever else the config holds, so an option added later is not forgotten here.
  const shared = JSON.stringify({ ...config, namespaces: 0, watchFiles: 0, patterns: 0 });
  const last = builds.get(config.configFile);
  const kept = new Map<string, Kept>();
  for (const ns of config.namespaces) {
    const files = config.locales.map((locale) => ns.file(locale));
    const settings = JSON.stringify([shared, files, gaps]);
    const adapter = ns.format;
    const texts = files.map((file) => readText(file));
    let built = last?.get(ns.name);
    if (
      built?.settings !== settings ||
      built.adapter !== adapter ||
      texts.some((text, i) => text !== built?.texts[i])
    ) {
      const fresh: Output = { diagnostics: [], files: new Map() };
      const keys = buildNamespace(ns, { config, texts, out: fresh, gaps });
      placeDiagnostics(fresh.diagnostics, { files, texts, adapter });
      built = { settings, adapter, texts, keys, ...fresh };
    }
    kept.set(ns.name, built);
    out.diagnostics.push(...built.diagnostics);
    if (used) {
      const keys = unusedKeys(built, {
        ns: ns.name,
        used: used.get(ns.name),
        locale: config.sourceLocale,
        file: ns.file(config.sourceLocale),
      });
      placeDiagnostics(keys, { files, texts, adapter });
      out.diagnostics.push(...unfollowed(ns.name, used.get(ns.name)), ...keys);
    }
    for (const [file, content] of built.files) {
      out.files.set(file, content);
    }
  }
  builds.set(config.configFile, kept);
}
