import { missingParser } from '@parlajs/compiler/usage';
import type { Framework } from '@parlajs/compiler/usage';
import type { Check, DiagnosticInput } from '@x18n/core';

import type { Declared } from './types.ts';

/** Warns once per framework whose compiler is not installed, so its files count as read whole. */
export function missingCheck(declared: Declared): Check {
  return {
    id: 'parla-missing-parser',
    defaultSeverity: 'warning',
    description: 'A framework whose compiler is not installed, so each of its files counts as read',
    *run(ctx): Generator<DiagnosticInput> {
      const named = new Set<Framework>();
      // By path, so the file named stays the same however scans interleave.
      for (const [file, framework] of [...declared.missing].toSorted(([a], [b]) =>
        a < b ? -1 : 1,
      )) {
        // A file deleted since its scan has no text.
        if (!named.has(framework) && ctx.text(file) !== undefined) {
          named.add(framework);
          const location = { path: file, range: { start: 0, end: 0 } };
          yield { message: missingParser(framework), location };
        }
      }
    },
  };
}
