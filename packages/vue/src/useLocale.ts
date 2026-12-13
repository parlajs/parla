import type { Locale } from '@parlajs/core';
import { computed } from 'vue';
import type { ComputedRef } from 'vue';

import { useInstance } from './install.ts';
import type { Parla } from './parla.ts';

/** The current locale, the supported ones, a switch that loads first, and how the last one went. */
export function useLocale(): {
  readonly locale: ComputedRef<Locale>;
  readonly locales: ComputedRef<ReadonlyArray<Locale>>;
  readonly switchLocale: Parla['switchLocale'];
  readonly pending: ComputedRef<boolean>;
  readonly error: ComputedRef<unknown>;
} {
  const parla = useInstance();
  return {
    locale: computed(() => parla.value.locale),
    locales: computed(() => parla.value.locales),
    switchLocale: async (locale) => parla.value.switchLocale(locale),
    pending: computed(() => parla.value.pending),
    error: computed(() => parla.value.error),
  };
}
