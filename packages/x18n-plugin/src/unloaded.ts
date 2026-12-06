import type { Check, DiagnosticInput } from '@x18n/core';

import type { Declared } from './types.ts';

/** Warns of a namespace a Vue or Svelte `useParla` reads that no code loads. */
export function unloadedCheck(declared: Declared): Check {
  return {
    id: 'parla-unloaded-namespace',
    defaultSeverity: 'warning',
    description: 'A namespace that a Vue or Svelte `useParla` reads, and no code loads',
    *run(ctx): Generator<DiagnosticInput> {
      // A file deleted since its scan has no text.
      const live = [...declared.sites].filter(([file]) => ctx.text(file) !== undefined);
      const loaded = new Set(live.flatMap(([, { loads }]) => loads));
      for (const [file, { reads }] of live) {
        for (const { namespace, range } of reads.filter((read) => !loaded.has(read.namespace))) {
          yield {
            message: `No code loads "${namespace}", so \`useParla\` throws: load it in the route's loader, or in a <ParlaLoad> above this component.`,
            location: { path: file, range },
          };
        }
      }
    },
  };
}
