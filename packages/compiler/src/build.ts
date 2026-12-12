import path from 'node:path';

import { ConfigError } from './config/config.ts';
import type { ResolvedConfig } from './config/config.ts';
import { loadConfig } from './config/load.ts';
import type { Diagnostic } from './diagnostics.ts';
import { writeOutput } from './generate/files.ts';
import type { Output } from './generate/namespace.ts';
import { buildNamespaces } from './generate/namespaces.ts';
import { usedKeys } from './usage/used.ts';

export interface BuildOptions {
  cwd?: string;
  /** Path to the config file, relative to `cwd`. */
  config?: string | undefined;
  /** `false` writes nothing: a check. */
  write?: boolean | undefined;
  /** Scan the sources `usage` lists, for `pruned` and unused keys; a watcher scans nothing. */
  usage?: boolean | undefined;
  /** `build --prune`: scan, and cut `outDir`'s chunks as `usage.prune` says. */
  prune?: boolean | undefined;
  /** `check --gaps`: report a fallback locale's gaps, unless only its bases lend it text. */
  gaps?: boolean | undefined;
}

export interface BuildResult {
  config: ResolvedConfig;
  diagnostics: Array<Diagnostic>;
  written: Array<string>;
  /** Files an earlier build generated that this one no longer does. */
  removed: Array<string>;
  /** With `usage.prune`, each chunk the build cuts, by the path of the whole one in `outDir`. */
  pruned: Map<string, string>;
}

export async function build(options: BuildOptions = {}): Promise<BuildResult> {
  const config = await loadConfig(options.cwd ?? process.cwd(), options.config);
  if (options.prune === true && config.usage?.prune !== true) {
    throw new ConfigError('--prune needs usage.prune in the config');
  }
  const out: Output = { diagnostics: [], files: new Map(), pruned: new Map() };
  const scans = options.usage === true || options.prune === true;
  const used = scans && config.usage ? await usedKeys(config.usage, config) : undefined;
  buildNamespaces(config, { out, used, gaps: options.gaps === true });
  const pruned = new Map(
    [...out.pruned].map(([rel, code]) => [path.join(config.outDir, rel), code]),
  );
  if (options.write === false) {
    return { config, diagnostics: out.diagnostics, written: [], removed: [], pruned };
  }
  // Any later build writes the whole chunks back: they differ from the disk's.
  const files = options.prune === true ? new Map([...out.files, ...out.pruned]) : out.files;
  const { written, removed } = writeOutput(config, files);
  return { config, diagnostics: out.diagnostics, written, removed, pruned };
}
