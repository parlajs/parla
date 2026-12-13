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
      for (const [file, ranges] of declared.frozen) {
        // A file deleted since its scan has no text.
        for (const range of ctx.text(file) === undefined ? [] : ranges) {
          yield { message: MESSAGE, location: { path: file, range } };
        }
      }
    },
  };
}
