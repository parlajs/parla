import type { Check, DiagnosticInput } from '@x18n/core';

import type { Declared } from './types.ts';

/** Errs on a Parla config x18n does not scan: its scan keeps its namespaces' keys from deletion. */
export function guardCheck(declared: Declared): Check {
  return {
    id: 'parla-config-unscanned',
    defaultSeverity: 'error',
    description: 'A Parla config that x18n does not scan, so `planUnused` may delete its messages',
    *run(ctx): Generator<DiagnosticInput> {
      const scanned = new Set<string>();
      for (const usage of ctx.usages()) {
        if (usage.kind === 'accessor' && usage.dynamic === 'unknown') {
          scanned.add(usage.path);
        }
      }
      for (const [file, names] of declared.configs) {
        if (names.length > 0 && !scanned.has(file)) {
          yield {
            message: `x18n does not scan ${file}, so it may delete Parla's messages: add it to usage.include.`,
            location: { path: file, range: { start: 0, end: 0 } },
          };
        }
      }
    },
  };
}
