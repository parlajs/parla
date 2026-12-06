import { readFileSync } from 'node:fs';
import path from 'node:path';

import { frozenReads } from '@parlajs/compiler/usage';
import type { Check, DiagnosticInput } from '@x18n/core';

import type { Declared } from './types.ts';

const MESSAGE =
  'Read once, this namespace keeps the first locale: read `t.ns` where it renders, or in a function, `computed`, `createMemo` or `$derived`.';

/** Warns of a namespace read once from a `t` that follows the locale. */
export function frozenCheck(declared: Declared): Check {
  return {
    id: 'parla-frozen-namespace',
    defaultSeverity: 'warning',
    description: 'A namespace read once from a `t` that follows the locale keeps the first locale',
    *run(ctx): Generator<DiagnosticInput> {
      const files = new Set<string>();
      for (const usage of ctx.usages()) {
        if (usage.kind === 'accessor') {
          files.add(usage.path);
        }
      }
      for (const file of declared.root ? files : []) {
        let text: string;
        try {
          text = readFileSync(path.join(declared.root, file), 'utf8');
        } catch {
          continue;
        }
        for (const range of frozenReads(file, text)) {
          yield { message: MESSAGE, location: { path: file, range } };
        }
      }
    },
  };
}
