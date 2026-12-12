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
  /** `check --unused`: scan the sources `usage` lists, and report the keys none reads. */
  unused?: boolean | undefined;
  /** `vite build`: scan, and fill `pruned` as `usage.prune` says. */
  bundle?: boolean | undefined;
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
  /** With `bundle` or `prune`, each chunk `usage.prune` cuts, by the path of the whole one in `outDir`. */
  pruned: Map<string, string>;
}

export async function build(options: BuildOptions = {}): Promise<BuildResult> {
  const config = await loadConfig(options.cwd ?? process.cwd(), options.config);
  const prune = options.prune === true;
  if (prune && config.usage?.prune !== true) {
    throw new ConfigError('pruning outDir needs usage.prune in the config');
  }
  const unused = options.unused === true;
  if (unused && !config.usage) {
    throw new ConfigError('reporting unused messages needs usage in the config');
  }
  const out: Output = { diagnostics: [], files: new Map(), pruned: new Map() };
  // A cut chunk compiles its messages again: only a build that ships it pays.
  const cuts = (prune || options.bundle === true) && config.usage?.prune === true;
  const used = (cuts || unused) && config.usage;
  buildNamespaces(config, {
    out,
    used: used ? await usedKeys(used, config) : undefined,
    gaps: options.gaps === true,
    cuts,
    unused,
  });
  // Any later build writes the whole chunks back: they differ from the disk's.
  const files = prune ? new Map([...out.files, ...out.pruned]) : out.files;
  const { written, removed } =
    (options.write ?? true) ? writeOutput(config, files) : { written: [], removed: [] };
  const pruned = new Map(
    [...out.pruned].map(([rel, code]) => [path.join(config.outDir, rel), code]),
  );
  return { config, diagnostics: out.diagnostics, written, removed, pruned };
}
