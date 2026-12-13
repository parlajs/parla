import type { Locale } from '@parlajs/core';

import { useSource } from './context.ts';
import type { Parla } from './parla.ts';

/** The locale on screen, the supported ones, a switch that loads first, and how the last one went. */
export function useLocale(): {
  readonly locale: Locale;
  readonly locales: ReadonlyArray<Locale>;
  readonly switchLocale: Parla['switchLocale'];
  readonly pending: boolean;
  readonly error: unknown;
} {
  const source = useSource();
  return {
    get locale(): Locale {
      return source.locale;
    },
    get locales(): ReadonlyArray<Locale> {
      return source.parla.locales;
    },
    switchLocale: async (locale) => source.parla.switchLocale(locale),
    get pending(): boolean {
      return source.pending;
    },
    get error(): unknown {
      return source.error;
    },
  };
}
