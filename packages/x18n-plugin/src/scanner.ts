import path from 'node:path';

import { reachesNamespaces, scanUsages, USAGE_EXTENSIONS } from '@parlajs/compiler/usage';
import type { Scan } from '@parlajs/compiler/usage';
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

/** Parla's `t.cart.items()` chains, which x18n's JS scanner does not read, as x18n's usages. */
export function accessorScanner(callees: ReadonlySet<string>, declared: Declared): Scanner {
  return {
    id: 'parla:accessor',
    extensions: [...USAGE_EXTENSIONS],
    scan(file): { usages: Array<Usage> } {
      const scan = scanUsages(file, callees);
      declared.sites.set(file.path, scan.sites);
      const usages = scan.usages.map(({ namespace, key, prefix, range, call }): Usage =>
        prefix
          ? {
              kind: 'accessor',
              namespace,
              // A `keyPrefix`, as x18n would write `raw` over the range on a rename, dot included; the
              // dot keeps `status` from reaching `statusText`.
              raw: '',
              keyPrefix: key ? `${key}.` : undefined,
              range,
              dynamic: 'prefix',
            }
          : {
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
            },
      );
      // So x18n counts none of their keys unused, nor deletes one.
      for (const namespace of unfollowed(scan, { file: file.path, declared })) {
        const range = { start: 0, end: 0 };
        usages.push({ kind: 'accessor', namespace, raw: '', range, dynamic: 'prefix' });
      }
      return { usages };
    },
  };
}
