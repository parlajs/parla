import type { Locale } from '@parlajs/core';
import { showing } from '@parlajs/core/adapter';
import { onDestroy } from 'svelte';

import type { Parla } from './parla.ts';

/** An instance and the locale on screen, which Svelte may hold back while data loads. */
export class Source {
  readonly parla: Parla;
  // Rather than `parla.locale`, which is ahead of the screen meanwhile.
  locale: Locale;
  pending: boolean;
  error: unknown;

  constructor(parla: Parla) {
    this.parla = parla;
    this.locale = $state(parla.locale);
    this.pending = $state(parla.pending);
    this.error = $state.raw(parla.error);
    // Run once Svelte shows the locale, not while it holds a switch back.
    $effect.pre(() => showing(parla, this.locale));
    onDestroy(
      parla.subscribe(() => {
        this.locale = parla.locale;
        this.pending = parla.pending;
        this.error = parla.error;
      }),
    );
  }
}
