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
  /** `check --unused`: scan the sources `usage` lists, and report the keys and listed namespaces none reads. */
  unused?: boolean | undefined;
  /** `check --gaps`: report a fallback locale's gaps, unless only its bases lend it text. */
  gaps?: boolean | undefined;
}

export interface BuildResult {
  config: ResolvedConfig;
  diagnostics: Array<Diagnostic>;
  written: Array<string>;
  /** Files an earlier build generated that this one no longer does. */
  removed: Array<string>;
}

export async function build(options: BuildOptions = {}): Promise<BuildResult> {
  const config = await loadConfig(options.cwd ?? process.cwd(), options.config);
  if (options.unused === true && !config.usage) {
    throw new ConfigError('reporting unused messages needs usage in the config');
  }
  const out: Output = { diagnostics: [], files: new Map() };
  const scan =
    options.unused === true && config.usage ? await usedKeys(config.usage, config) : undefined;
  out.diagnostics.push(...(scan?.diagnostics ?? []));
  buildNamespaces(config, { out, used: scan?.used, gaps: options.gaps === true });
  const { written, removed } =
    (options.write ?? true) ? writeOutput(config, out.files) : { written: [], removed: [] };
  return { config, diagnostics: out.diagnostics, written, removed };
}
