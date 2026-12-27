import type { Check, DiagnosticInput } from '@x18n/core';

import type { Declared } from './types.ts';

/** Warns of a namespace a `useParla` lists and its `t` never reads. */
export function unusedCheck(declared: Declared): Check {
  return {
    id: 'parla-unused-namespace',
    defaultSeverity: 'warning',
    description: 'A namespace that a `useParla` lists, and its `t` never reads',
    *run(ctx): Generator<DiagnosticInput> {
      for (const [file, unread] of declared.unread) {
        // A file deleted since its scan has no text.
        for (const { namespace, range } of ctx.text(file) === undefined ? [] : unread) {
          yield {
            message: `Nothing here reads "${namespace}" from \`t\`: take it out of the list.`,
            location: { path: file, range },
          };
        }
      }
    },
  };
}
