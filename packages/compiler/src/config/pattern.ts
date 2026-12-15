import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { isIdentifier } from '../types/names.ts';

import { ConfigError } from './config.ts';
import type { FormatAdapter, NamespaceConfig } from './config.ts';

// On `globalThis`: a config may import another copy of this package than the one loading it.
const ROOT = Symbol.for('@parlajs/compiler/config-root');
/** Settles once the last config import queued has ended. */
const QUEUE = Symbol.for('@parlajs/compiler/config-queue');
const scope = globalThis as { [ROOT]?: string | undefined; [QUEUE]?: Promise<undefined> };

/** Has `fromPattern` read patterns from `root` while `load` imports a config, one at a time. */
export async function inConfigRoot<T>(root: string, load: () => Promise<T>): Promise<T> {
  const previous = scope[QUEUE];
  const done = Promise.withResolvers<undefined>();
  scope[QUEUE] = done.promise;
  await previous;
  scope[ROOT] = root;
  try {
    return await load();
  } finally {
    scope[ROOT] = undefined;
    done.resolve(undefined);
  }
}

const escape = (text: string): string => text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);

/** Matches a path, `/`-separated, that `pattern` describes: `{namespace}` captured, `{locale}` any. */
function matcher(pattern: string): RegExp {
  let locale = false;
  const source = pattern
    .split(/(?<token>\{locale\}|\{namespace\})/)
    .map((part) => {
      if (part === '{namespace}') {
        return '(?<namespace>[^/]+)';
      }
      if (part === '{locale}') {
        const first = !locale;
        locale = true;
        return first ? '(?<locale>[^/]+)' : String.raw`\k<locale>`;
      }
      return escape(part);
    })
    .join('');
  return new RegExp(`^${source}$`);
}

const posix = (file: string): string => file.replaceAll('\\', '/');

/** Whether `file` is a catalog `pattern`, absolute, would find. */
export const matchesPattern = (pattern: string, file: string): boolean =>
  matcher(posix(pattern)).test(posix(file));

/** Every file under `root` that `pattern` describes, by the name it captures, sorted. */
function scanPattern(pattern: string, root: string): Map<string, string> {
  const absolute = posix(path.resolve(root, pattern));
  if (!absolute.includes('{locale}') || absolute.split('{namespace}').length !== 2) {
    throw new ConfigError(`fromPattern("${pattern}") needs {locale} and one {namespace}`);
  }
  const whole = matcher(absolute);
  // Walked a segment at a time: only one with a token lists its folder.
  const [drive = '', ...segments] = absolute.split('/');
  let found = [drive];
  for (const segment of segments) {
    const tokens = segment.split(/\{locale\}|\{namespace\}/);
    const own = new RegExp(`^${tokens.map((part) => escape(part)).join('[^/]+')}$`);
    found = found.flatMap((dir) => {
      if (tokens.length === 1) {
        return [`${dir}/${segment}`];
      }
      try {
        return readdirSync(`${dir}/`)
          .filter((name) => own.test(name))
          .map((name) => `${dir}/${name}`);
      } catch {
        return [];
      }
    });
  }
  const names = new Map<string, string>();
  for (const file of found.toSorted()) {
    const name = whole.exec(file)?.groups?.['namespace'];
    if (
      name !== undefined &&
      !names.has(name) &&
      statSync(file, { throwIfNoEntry: false })?.isFile()
    ) {
      names.set(name, path.resolve(file));
    }
  }
  if (names.size === 0) {
    throw new ConfigError(`fromPattern("${pattern}") matches no file in ${root}`);
  }
  return new Map([...names].toSorted(([a], [b]) => (a < b ? -1 : 1)));
}

/** The namespaces `pattern` finds, `path` and `pattern` relative to the config unless `root` is. */
function entries(
  pattern: string,
  { format, root, absolute }: { format: FormatAdapter; root: string; absolute: boolean },
): Record<string, NamespaceConfig> {
  const at = absolute ? path.resolve(root, pattern) : pattern;
  return Object.fromEntries(
    [...scanPattern(pattern, root).keys()].map((name) => [
      name,
      { format, path: at.replace('{namespace}', name), pattern: at },
    ]),
  );
}

/**
 * A namespace per `{namespace}` that `pattern` finds under any locale, such as
 * `locales/{locale}/{namespace}.json`, relative to the config. `root` is for a config imported by
 * another tool than parla's.
 */
export function fromPattern(
  pattern: string,
  format: FormatAdapter,
  options: { readonly root?: string } = {},
): Record<string, NamespaceConfig> {
  const root = options.root ?? scope[ROOT];
  if (root === undefined) {
    throw new ConfigError(
      `fromPattern("${pattern}") outside parla's config loading needs { root }`,
    );
  }
  return entries(pattern, { format, root, absolute: options.root !== undefined });
}

/**
 * The namespaces again, each pattern scanned anew, as Node keeps an imported config: an entry
 * without one stays, and replaces a found one of its name or `path`.
 */
export function rescan(
  namespaces: Record<string, NamespaceConfig>,
  root: string,
): { namespaces: Record<string, NamespaceConfig>; patterns: Array<string> } {
  const own = Object.entries(namespaces).filter(([, ns]) => ns.pattern === undefined);
  const paths = new Set(own.map(([, ns]) => path.resolve(root, ns.path)));
  const formats = new Map<string, FormatAdapter>();
  for (const ns of Object.values(namespaces)) {
    if (ns.pattern !== undefined && !formats.has(ns.pattern)) {
      formats.set(ns.pattern, ns.format);
    }
  }
  const found: Array<[string, NamespaceConfig]> = [];
  for (const [pattern, format] of formats) {
    for (const [name, ns] of Object.entries(entries(pattern, { format, root, absolute: false }))) {
      if (!paths.has(path.resolve(root, ns.path)) && !own.some(([key]) => key === name)) {
        if (!isIdentifier(name)) {
          const file = scanPattern(pattern, root).get(name) ?? '';
          throw new ConfigError(
            `${posix(path.relative(root, file))}: "${name}" is no identifier, so it cannot name a namespace: list the file by hand under another name`,
          );
        }
        found.push([name, ns]);
      }
    }
  }
  return {
    namespaces: Object.fromEntries([...found, ...own]),
    patterns: [...formats.keys()].map((pattern) => path.resolve(root, pattern)),
  };
}
