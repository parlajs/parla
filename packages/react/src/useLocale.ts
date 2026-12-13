import type { Locale } from '@parlajs/core';
import { useSyncExternalStore } from 'react';

import { useParlaInstance } from './provider.ts';
import type { Parla } from './server.ts';

/** The current locale, the supported ones, a switch that loads first, and how the last one went. */
export function useLocale(): {
  readonly locale: Locale;
  readonly locales: ReadonlyArray<Locale>;
  readonly switchLocale: Parla['switchLocale'];
  readonly pending: boolean;
  readonly error: unknown;
} {
  const parla = useParlaInstance();
  const pending = (): boolean => parla.pending;
  const error = (): unknown => parla.error;
  return {
    locale: parla.locale,
    locales: parla.locales,
    switchLocale: parla.switchLocale,
    pending: useSyncExternalStore(parla.subscribe, pending, pending),
    error: useSyncExternalStore(parla.subscribe, error, error),
  };
}
