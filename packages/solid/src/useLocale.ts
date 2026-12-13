import type { Locale } from '@parlajs/core';
import type { Accessor } from 'solid-js';

import type { Parla } from './parla.ts';
import { useSource } from './provider.ts';

/** The locale on screen, the supported ones, a switch that loads first, and how the last one went. */
export function useLocale(): {
  readonly locale: Accessor<Locale>;
  readonly locales: Accessor<ReadonlyArray<Locale>>;
  readonly switchLocale: Parla['switchLocale'];
  readonly pending: Accessor<boolean>;
  readonly error: Accessor<unknown>;
} {
  const source = useSource();
  return {
    locale: () => source().locale(),
    locales: () => source().parla.locales,
    switchLocale: async (locale) => source().parla.switchLocale(locale),
    pending: () => source().pending(),
    error: () => source().error(),
  };
}
