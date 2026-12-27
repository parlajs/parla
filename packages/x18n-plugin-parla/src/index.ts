import type { Plugin } from '@x18n/core';

import { configFinder } from './configs.ts';
import { frozenCheck } from './frozen.ts';
import { guardCheck } from './guards.ts';
import { missingCheck } from './missing.ts';
import { placeholders } from './placeholders.ts';
import { accessorScanner } from './scanner.ts';
import type { Declared } from './types.ts';
import { unloadedCheck } from './unloaded.ts';
import { unusedCheck } from './unused.ts';

export interface ParlaOptions {
  /** Hooks that take a list of namespaces and return `{ t }`. Default: Parla's `useParla`. */
  readonly callees?: ReadonlyArray<string>;
  /** Parla configs whose namespaces x18n reads, relative to the root. Default: every `parla.config.ts` or `.mts`. */
  readonly configs?: ReadonlyArray<string>;
}

/** The x18n plugin: Parla's catalogs, `t.ns.key()` usages, ICU and MF2 params, and namespaces read once, never read, or that nothing loads. */
export default function parla(options: ParlaOptions = {}): Plugin {
  const declared: Declared = {
    functions: {},
    formats: new Map(),
    syntaxes: new Map(),
    markup: [],
    branchy: new Set(),
    outputs: [],
    configs: new Map(),
    keys: new Map(),
    sites: new Map(),
    frozen: new Map(),
    unread: new Map(),
    missing: new Map(),
    root: '',
  };
  return {
    name: 'parla',
    enforce: 'pre',
    runtime: 'node',
    localeFinders: [configFinder(options.configs, declared)],
    scanners: [accessorScanner(new Set(options.callees ?? ['useParla']), declared)],
    placeholders: [placeholders(declared)],
    checks: [
      frozenCheck(declared),
      unloadedCheck(declared),
      unusedCheck(declared),
      guardCheck(declared),
      missingCheck(declared),
    ],
  };
}
