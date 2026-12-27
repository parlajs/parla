import path from 'node:path';

import type { MessageInfo } from '../compile/info.ts';
import type { FormatAdapter, ResolvedConfig, ResolvedNamespace } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';
import { interfaceName } from '../types/names.ts';

import { allowsGaps } from './checks.ts';
import { compileLocale } from './locale.ts';
import { namespaceDeclaration, namespaceModule } from './modules.ts';
import { readCatalog } from './read.ts';
import type { CatalogText, Entry } from './read.ts';

/** What a build collects: its diagnostics, and the files to write by path under `outDir`. */
export interface Output {
  readonly diagnostics: Array<Diagnostic>;
  readonly files: Map<string, string>;
}

interface Read {
  readonly catalogs: Map<string, Map<string, Entry>>;
  /** A locale, or `locale\0key`, already reported: what it lacks is the same problem. */
  readonly reported: Set<string>;
}

function readCatalogs(
  ns: ResolvedNamespace,
  {
    config,
    adapter,
    texts,
    diagnostics,
    gaps,
  }: {
    config: ResolvedConfig;
    adapter: FormatAdapter;
    texts: ReadonlyArray<CatalogText>;
    gaps: boolean;
  } & Pick<Output, 'diagnostics'>,
): Read {
  const catalogs = new Map<string, Map<string, Entry>>();
  const reported = new Set<string>();
  for (const [index, locale] of config.locales.entries()) {
    const read = readCatalog(ns, {
      locale,
      adapter,
      text: texts[index],
      report: (d) => {
        reported.add(d.key ? `${locale}\0${d.key}` : locale);
        diagnostics.push({ ...d, namespace: ns.name, locale });
      },
    });
    if (!read.exists && (locale === config.sourceLocale || !allowsGaps(config, { locale, gaps }))) {
      reported.add(locale);
      diagnostics.push({
        level: locale === config.sourceLocale ? 'error' : 'warning',
        code: 'missing-file',
        namespace: ns.name,
        locale,
        file: read.file,
        message: 'no such file: create it',
      });
    }
    catalogs.set(locale, read.entries);
  }
  return { catalogs, reported };
}

/** A namespace's chunk per locale, its object and its types, from its catalogs' `texts` per locale. */
export function buildNamespace(
  ns: ResolvedNamespace,
  {
    config,
    texts,
    out,
    gaps,
  }: {
    config: ResolvedConfig;
    texts: ReadonlyArray<CatalogText>;
    out: Output;
    gaps: boolean;
  },
): ReadonlyArray<string> {
  const { diagnostics, files } = out;
  const adapter = ns.format;
  const read = readCatalogs(ns, { config, adapter, texts, diagnostics, gaps });
  for (const key of read.catalogs.get(config.sourceLocale)?.keys() ?? []) {
    if (key === 'then' || key.endsWith('.then')) {
      diagnostics.push({
        level: 'warning',
        code: 'then-key',
        namespace: ns.name,
        locale: config.sourceLocale,
        key,
        file: ns.file(config.sourceLocale),
        message:
          'makes its group a thenable, which `await` or an async return never settles: rename it',
      });
    }
  }
  const sourceInfo = new Map<string, { info: MessageInfo; source: string }>();
  // The source locale first, so every translation has its source message to compare against.
  const locales = [config.sourceLocale, ...config.locales.filter((l) => l !== config.sourceLocale)];
  // One chunk for locales whose code is the same, as a locale that borrows every message's is.
  const written = new Map<string, string>();
  const chunkOf = new Map<string, string>();
  for (const locale of locales) {
    const code = compileLocale(locale, { ...read, config, ns, sourceInfo, diagnostics, gaps });
    const of = written.get(code) ?? locale;
    written.set(code, of);
    chunkOf.set(locale, of);
    files.set(path.join('messages', of, `${ns.name}.js`), code);
  }
  files.set(
    path.join('namespaces', `${ns.name}.js`),
    namespaceModule(ns.name, {
      exported: ns.name,
      chunks: config.locales.map((locale) => [locale, chunkOf.get(locale) ?? locale]),
    }),
  );
  files.set(
    path.join('namespaces', `${ns.name}.d.ts`),
    namespaceDeclaration(config, {
      namespace: ns.name,
      iface: interfaceName(ns.name),
      exported: ns.name,
      messages: sourceInfo,
    }),
  );
  return [...(read.catalogs.get(config.sourceLocale)?.keys() ?? [])];
}
