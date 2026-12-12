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
      message: `no source in usage reads it${pruned && prunable(used, key) ? ', so the build leaves it out' : ''}`,
    }));
}

/** Where a source reads the namespace where the scan cannot follow, so no key counts as unused. */
function unfollowed({
  ns,
  used,
  pruned,
}: {
  ns: string;
  used: Used | undefined;
  pruned: boolean;
}): Array<Diagnostic> {
  const [first, ...more] = used?.escapes ?? [];
  if (!first) {
    return [];
  }
  const also =
    more.length > 0 ? `, and in ${more.length} more file${more.length === 1 ? '' : 's'}` : '';
  return [
    {
      level: 'info',
      code: 'unfollowed-read',
      namespace: ns,
      ...first,
      message: `read where the scan cannot follow${also}, so no key counts as unused${pruned ? ' and the build keeps every one' : ''}`,
    },
  ];
}

/**
 * Every namespace's output, the last build's where nothing the namespace reads has changed. With
 * `used`, unused keys warn, and with `usage.prune`, `out.pruned` holds the chunks without them.
 */
export function buildNamespaces(
  config: ResolvedConfig,
  { out, used, gaps }: { out: Output; used: ReadonlyMap<string, Used> | undefined; gaps: boolean },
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
  const prune = used !== undefined && config.usage?.prune === true;
  const last = builds.get(config.configFile);
  const kept = new Map<string, Kept>();
  for (const ns of config.namespaces) {
    const names = { iface: ifaces.get(ns.name) ?? '', exported: exports.get(ns.name) ?? '' };
    const files = config.locales.map((locale) => ns.file(locale));
    const settings = JSON.stringify([shared, ns.format, names, files, gaps]);
    const adapter = config.formats[ns.format];
    const texts = files.map((file) => readText(file));
    const keep = (key: string): boolean => !prune || !prunable(used.get(ns.name), key);
    let built = last?.get(ns.name);
    if (
      built?.settings !== settings ||
      built.adapter !== adapter ||
      texts.some((text, i) => text !== built?.texts[i]) ||
      // A source edit recompiles only the namespaces whose kept keys it changes.
      built.kept !== (prune ? built.keys.filter((key) => keep(key)).join('\n') : undefined)
    ) {
      const fresh: Output = { diagnostics: [], files: new Map(), pruned: new Map() };
      const keys = buildNamespace(ns, { config, names, texts, out: fresh, keep, gaps });
      placeDiagnostics(fresh.diagnostics, { files, texts, adapter });
      built = {
        settings,
        adapter,
        texts,
        keys,
        kept: prune ? keys.filter((key) => keep(key)).join('\n') : undefined,
        ...fresh,
      };
    }
    kept.set(ns.name, built);
    out.diagnostics.push(...built.diagnostics);
    if (used) {
      const unused = unusedKeys(built, {
        ns: ns.name,
        used: used.get(ns.name),
        pruned: prune,
        locale: config.sourceLocale,
        file: ns.file(config.sourceLocale),
      });
      placeDiagnostics(unused, { files, texts, adapter });
      out.diagnostics.push(
        ...unfollowed({ ns: ns.name, used: used.get(ns.name), pruned: prune }),
        ...unused,
      );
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
