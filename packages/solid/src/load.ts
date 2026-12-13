import type { Namespace } from '@parlajs/core';
import { createComponent, createMemo, Loading, Show } from 'solid-js';
import type { Element } from 'solid-js';

import { useParla } from './useParla.ts';

type List = ReadonlyArray<Namespace>;

// Show's keyed overload: `createComponent` would infer the last one.
const Keyed: (props: {
  readonly when: List;
  readonly keyed: true;
  readonly children: (namespaces: List) => Element;
}) => Element = Show;

function Gate(props: { readonly namespaces: List; readonly children?: Element }): Element {
  const { namespaces } = props;
  const { t } = useParla(namespaces);
  // Waits for every namespace, though the children may read none; `true` again at a switch, so they are made once.
  const ready = createMemo(() =>
    namespaces.every(({ name }) => (t as Record<string, unknown>)[name] !== undefined),
  );
  return createMemo(() => ready() && props.children) as unknown as Element;
}

/**
 * Loads the namespaces, all at once, showing `fallback` meanwhile: a `<Loading>` for a part of a page
 * that no route loads. A locale switch never shows it again, as `switchLocale` loads first.
 */
export function ParlaLoad(props: {
  readonly namespaces: List;
  readonly fallback?: Element;
  readonly children?: Element;
}): Element {
  return createComponent(Loading, {
    get fallback() {
      return props.fallback;
    },
    // A new list shows the fallback again, as a first one does.
    get on() {
      return props.namespaces;
    },
    get children() {
      // Keyed: a new list is a new `useParla`, which retains it and releases the old one.
      return createComponent(Keyed, {
        get when() {
          return props.namespaces;
        },
        keyed: true,
        children: (namespaces) =>
          createComponent(Gate, {
            namespaces,
            get children() {
              return props.children;
            },
          }),
      });
    },
  });
}
