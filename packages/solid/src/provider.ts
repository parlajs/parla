import type { Locale } from '@parlajs/core';
import { checkInstance, parlaMessage } from '@parlajs/core/adapter';
import {
  createComponent,
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  useContext,
} from 'solid-js';
import type { Accessor, Element } from 'solid-js';

import type { Parla } from './parla.ts';

export interface Source {
  readonly parla: Parla;
  readonly locale: Accessor<Locale>;
  readonly pending: Accessor<boolean>;
  readonly error: Accessor<unknown>;
}

const ParlaContext = createContext<Accessor<Source> | null>(null);

export function ParlaProvider(props: {
  readonly parla: Parla;
  readonly children?: Element;
}): Element {
  const source = createMemo(() => {
    const { parla } = props;
    checkInstance(parla);
    // A signal, as Solid holds a switch back while data loads: `parla.locale` is ahead of the screen.
    const [locale, setLocale] = createSignal<Locale>(parla.locale);
    const [pending, setPending] = createSignal(parla.pending);
    const [error, setError] = createSignal<unknown>(parla.error);
    onCleanup(
      parla.subscribe(() => {
        setLocale(parla.locale);
        setPending(parla.pending);
        // A function, as Solid would call an error that is one.
        setError(() => parla.error);
      }),
    );
    return { parla, locale, pending, error };
  });
  return createComponent(ParlaContext, {
    value: source,
    get children() {
      return props.children;
    },
  });
}

// Solid's own error for a missing provider names neither the context nor Parla.
export function useSource(): Accessor<Source> {
  const source = useContext(ParlaContext);
  if (!source) {
    throw new Error(parlaMessage('wrap your app in <ParlaProvider parla={…}>'));
  }
  return source;
}
