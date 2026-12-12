import type { FormatAdapter, ResolvedConfig } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';
import { exportNames, interfaceNames } from '../types/names.ts';
import { isUsed, prunable } from '../usage/used.ts';
import type { Used } from '../usage/used.ts';

import { buildNamespace } from './namespace.ts';
import type { Output } from './namespace.ts';
import { placeDiagnostics } from './positions.ts';
import { readText } from './read.ts';
import type { CatalogText } from './read.ts';

/** A namespace's output, and all it was built from. */
interface Kept {
  readonly settings: string;
  readonly adapter: FormatAdapter | undefined;
  readonly texts: ReadonlyArray<CatalogText>;
  readonly diagnostics: ReadonlyArray<Diagnostic>;
  readonly files: ReadonlyMap<string, string>;
  readonly pruned: ReadonlyMap<string, string>;
  /** The source locale's keys. */
  readonly keys: ReadonlyArray<string>;
  /** The keys its chunks have, when a build left some out. */
  readonly kept: string | undefined;
}

// Per config file, its last build: a watcher's rebuild compiles only the namespaces that changed.
const builds = new Map<string, Map<string, Kept>>();

/** The keys no source reads, as `unused-key` warnings. */
function unusedKeys(
  built: Kept,
  {
    ns,
    used,
    pruned,
    file,
    locale,
  }: { ns: string; used: Used | undefined; pruned: boolean; file: string; locale: string },
): Array<Diagnostic> {
  // A namespace read where the scan cannot follow may read any key.
  return built.keys
    .filter((key) => !used?.escapes.length && !isUsed(used, key))
    .map((key) => ({
      level: 'warning',
      code: 'unused-key',
      namespace: ns,
      locale,
      file,
      key,
      message: `no source in usage reads it${pruned && prunable(used, key) ? ', so pruning leaves it out' : ''}`,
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
 * `unused`, unused keys warn, and with `cuts`, `out.pruned` holds the chunks without them.
 */
export function buildNamespaces(
  config: ResolvedConfig,
  {
    out,
    used,
    gaps,
    cuts,
    unused,
  }: {
    out: Output;
    used: ReadonlyMap<string, Used> | undefined;
    gaps: boolean;
    cuts: boolean;
    unused: boolean;
  },
): void {
  const ifaces = interfaceNames(config.namespaces.map((ns) => ns.name));
  const exports = exportNames(ifaces);
  // Whatever else the config holds, so an option added later is not forgotten here.
  const shared = JSON.stringify({
    ...config,
    formats: Object.keys(config.formats),
    namespaces: 0,
    watchFiles: 0,
    watchFolders: 0,
  });
  const prune = config.usage?.prune === true;
  const last = builds.get(config.configFile);
  const kept = new Map<string, Kept>();
  for (const ns of config.namespaces) {
    const names = { iface: ifaces.get(ns.name) ?? '', exported: exports.get(ns.name) ?? '' };
    const files = config.locales.map((locale) => ns.file(locale));
    const settings = JSON.stringify([shared, ns.format, names, files, gaps]);
    const adapter = config.formats[ns.format];
    const texts = files.map((file) => readText(file));
    const keep = (key: string): boolean => !cuts || !prunable(used?.get(ns.name), key);
    let built = last?.get(ns.name);
    if (
      built?.settings !== settings ||
      built.adapter !== adapter ||
      texts.some((text, i) => text !== built?.texts[i]) ||
      // A source edit recompiles only the namespaces whose kept keys it changes.
      built.kept !== (cuts ? built.keys.filter((key) => keep(key)).join('\n') : undefined)
    ) {
      const fresh: Output = { diagnostics: [], files: new Map(), pruned: new Map() };
      const keys = buildNamespace(ns, { config, names, texts, out: fresh, keep, gaps });
      placeDiagnostics(fresh.diagnostics, { files, texts, adapter });
      built = {
        settings,
        adapter,
        texts,
        keys,
        kept: cuts ? keys.filter((key) => keep(key)).join('\n') : undefined,
        ...fresh,
      };
    }
    kept.set(ns.name, built);
    out.diagnostics.push(...built.diagnostics);
    if (used) {
      const keys = unused
        ? unusedKeys(built, {
            ns: ns.name,
            used: used.get(ns.name),
            pruned: prune,
            locale: config.sourceLocale,
            file: ns.file(config.sourceLocale),
          })
        : [];
      placeDiagnostics(keys, { files, texts, adapter });
      out.diagnostics.push(...unfollowed(ns.name, used.get(ns.name)), ...keys);
    }
    for (const [file, content] of built.files) {
      out.files.set(file, content);
    }
    for (const [file, content] of built.pruned) {
      out.pruned.set(file, content);
    }
  }
  builds.set(config.configFile, kept);
}
