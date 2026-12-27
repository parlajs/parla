import type { CustomFunctions, FormatAdapter } from '@parlajs/compiler';
import type { Framework, Listed, Range, Sites } from '@parlajs/compiler/usage';
import type { Plugin, Scanner } from '@x18n/core';

export type Usage = Awaited<ReturnType<Scanner['scan']>>['usages'][number];

export type PlaceholderSyntax = NonNullable<Plugin['placeholders']>[number];

export type Placeholder = ReturnType<PlaceholderSyntax['find']>[number];

export type LocaleFinder = NonNullable<Plugin['localeFinders']>[number];

export type Host = Parameters<LocaleFinder['find']>[0]['host'];

export type ReadFile = (path: string) => Promise<string | undefined>;

/** What the configs declare, filled once `configFinder` has loaded them. */
export interface Declared {
  readonly functions: Record<string, CustomFunctions[string]>;
  /** The configs' formats by name, the first config's winning. */
  readonly formats: Map<string, FormatAdapter>;
  /** Each message of a namespace in a format other than `icu` and `mf2`, to its parser. */
  readonly syntaxes: Map<string, FormatAdapter>;
  /** The configs' `markup`, which a call may leave out. */
  readonly markup: Array<string>;
  /** `ns:key` of each `:string` select whose keys need different params. */
  readonly branchy: Set<string>;
  /** Each config's namespaces, and where it writes them, for a loader whose path is built at run time. */
  readonly outputs: Array<{ root: string; outDir: string; names: Array<string> }>;
  /** Each config's namespaces, by its config's path: those a scan of the config keeps from deletion. */
  readonly configs: Map<string, Array<string>>;
  /** Each namespace's keys in the source locale, to tell a key from a member read on it. */
  readonly keys: Map<string, Set<string>>;
  /** Each scanned file's loads and reads, kept across scans as x18n skips an unchanged file. */
  readonly sites: Map<string, Sites>;
  /** Each scanned file's namespaces read once, found in the scan, as a check cannot wait. */
  readonly frozen: Map<string, Array<Range>>;
  /** Each scanned file's namespaces a hook lists and never reads. */
  readonly unread: Map<string, ReadonlyArray<Listed>>;
  /** Each scanned template whose framework's compiler is not installed, to that framework. */
  readonly missing: Map<string, Framework>;
  /** The host's root, which a check reads files from. */
  root: string;
}
