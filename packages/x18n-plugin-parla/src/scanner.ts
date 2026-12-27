import path from 'node:path';

import { frozenReads, reachesNamespaces, scanUsages } from '@parlajs/compiler/usage';
import type { KeyUsage, Range, Scan } from '@parlajs/compiler/usage';
import type { Scanner } from '@x18n/core';

import type { Declared, Usage } from './types.ts';

/** Every namespace a file reads where the scan cannot follow: escaped, or loaded by a built path. */
function unfollowed(
  scan: Scan,
  { file, declared }: { file: string; declared: Declared },
): Set<string> {
  const namespaces = new Set(scan.escaped);
  const at = path.resolve(declared.root, file);
  for (const { root, outDir, names } of declared.outputs) {
    if (scan.reaches.some((folder) => reachesNamespaces(folder, { file: at, root, outDir }))) {
      for (const name of names) {
        namespaces.add(name);
      }
    }
  }
  return namespaces;
}

/** The longest key of `keys` that `key` reads a member of, as `title` in `title.bind`. */
function readKey(keys: ReadonlySet<string> | undefined, key: string): string | undefined {
  if (!keys || keys.has(key)) {
    return undefined;
  }
  for (let dot = key.lastIndexOf('.'); dot > 0; dot = key.lastIndexOf('.', dot - 1)) {
    const head = key.slice(0, dot);
    if (keys.has(head)) {
      return head;
    }
  }
  return undefined;
}

/** A usage as x18n's. */
function toUsage(
  { namespace, key, prefix, range, call }: KeyUsage,
  { declared, text }: { declared: Declared; text: string },
): Usage {
  if (prefix) {
    return {
      kind: 'accessor',
      namespace,
      // A `keyPrefix`, as x18n would write `raw` over the range on a rename, dot included; the
      // dot keeps `status` from reaching `statusText`.
      raw: '',
      keyPrefix: key ? `${key}.` : undefined,
      range,
      dynamic: 'prefix',
    };
  }
  const read = readKey(declared.keys.get(namespace), key);
  if (read !== undefined) {
    // `t.ns.title.bind(…)` reads `title`, not a key `title.bind`.
    const end = text.startsWith(read, range.start) ? range.start + read.length : range.end;
    return { kind: 'accessor', namespace, raw: read, range: { ...range, end }, dynamic: false };
  }
  return {
    kind: 'accessor',
    namespace,
    raw: key,
    range,
    ...(call && {
      expression: call.range,
      // TypeScript checks such a select's params per key; x18n compares one flat list.
      params: declared.branchy.has(`${namespace}:${key}`) ? undefined : call.params,
    }),
    dynamic: false,
  };
}

/** Empty ranges no usage takes, as x18n keeps one usage per range of a file. */
function freeRanges(usages: ReadonlyArray<Usage>): () => Range {
  const taken = new Set(usages.map(({ range }) => `${range.start}:${range.end}`));
  let at = 0;
  return () => {
    while (taken.has(`${at}:${at}`)) {
      at += 1;
    }
    at += 1;
    return { start: at - 1, end: at - 1 };
  };
}

/**
 * Parla's `t.cart.items()` chains, which x18n's JS scanner does not read, as x18n's usages, and
 * in any other file, the namespaces it names.
 */
export function accessorScanner(callees: ReadonlySet<string>, declared: Declared): Scanner {
  return {
    id: 'parla:accessor',
    extensions: ['*'],
    async scan(file): Promise<{ usages: Array<Usage> }> {
      // Absolute, so the scan finds the packages a file imports.
      const at = path.resolve(declared.root, file.path);
      const scan = await scanUsages({ path: at, text: file.text }, callees);
      declared.sites.set(file.path, scan.sites);
      declared.unread.set(file.path, scan.unread);
      declared.frozen.set(file.path, await frozenReads(at, file.text));
      if (scan.missing) {
        declared.missing.set(file.path, scan.missing);
      } else {
        declared.missing.delete(file.path);
      }
      const usages = scan.usages
        // A `t` of any namespace may be no `t` at all, `data.user.name()`, unless no config is read.
        .filter(
          ({ namespace, any }) => !any || declared.keys.size === 0 || declared.keys.has(namespace),
        )
        .map((usage) => toUsage(usage, { declared, text: file.text }));
      const free = freeRanges(usages);
      // So x18n counts none of their keys unused, nor deletes one.
      for (const namespace of unfollowed(scan, { file: file.path, declared })) {
        usages.push({ kind: 'accessor', namespace, raw: '', range: free(), dynamic: 'prefix' });
      }
      // A config's namespaces, whose keys x18n reports unused but never deletes, as parla's build.
      for (const namespace of declared.configs.get(file.path) ?? []) {
        usages.push({ kind: 'accessor', namespace, raw: '', range: free(), dynamic: 'unknown' });
      }
      return { usages };
    },
  };
}
