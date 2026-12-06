import type { Namespace } from '@parlajs/core';
import { createComponent, createMemo, Loading } from 'solid-js';
import type { Element } from 'solid-js';

import { useParla } from './useParla.ts';

function Gate(props: {
  readonly namespaces: ReadonlyArray<Namespace>;
  readonly children?: Element;
}): Element {
  const { t } = useParla(props.namespaces);
  // Waits for every namespace, though the children may read none; `true` again at a switch, so they are made once.
  const ready = createMemo(() =>
    props.namespaces.every(({ name }) => (t as Record<string, unknown>)[name] !== undefined),
  );
  return createMemo(() => ready() && props.children) as unknown as Element;
}

/**
 * Loads the namespaces, all at once, showing `fallback` meanwhile: a `<Loading>` for a part of a page
 * that no route loads. A locale switch never shows it again, as `switchLocale` loads first.
 */
export function ParlaLoad(props: {
  readonly namespaces: ReadonlyArray<Namespace>;
  readonly fallback?: Element;
  readonly children?: Element;
}): Element {
  return createComponent(Loading, {
    get fallback() {
      return props.fallback;
    },
    get children() {
      return createComponent(Gate, {
        get namespaces() {
          return props.namespaces;
        },
        get children() {
          return props.children;
        },
      });
    },
  });
}
