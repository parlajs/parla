import { checkInstance, parlaMessage } from '@parlajs/core/adapter';
import { getContext, setContext } from 'svelte';

import type { Parla } from './parla.ts';
import { Source } from './source.svelte.ts';

const PARLA = Symbol('parla');

/** Provides the instance to the component's children: `<ParlaProvider>` calls it. */
export function provide(parla: Parla): void {
  checkInstance(parla);
  setContext(PARLA, new Source(parla));
}

export function useSource(): Source {
  const source = getContext<Source | undefined>(PARLA);
  if (!source) {
    throw new Error(parlaMessage('wrap your app in <ParlaProvider {parla}>'));
  }
  return source;
}
