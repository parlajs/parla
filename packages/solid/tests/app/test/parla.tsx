import { createParla, ParlaProvider } from '@parlajs/solid';
import type { Namespace } from '@parlajs/solid';
import type { Component, Element } from 'solid-js';

import { catalog } from '../src/parla/catalog.js';

const modules = import.meta.glob<Record<string, Namespace>>('../src/parla/namespaces/*.js', {
  eager: true,
});

const parla = createParla({ catalog });
await parla.load(Object.values(modules).flatMap((mod) => Object.values(mod)));

type Wrapper = Component<{ children: Element }>;

/** `<ParlaProvider>`, around a test's own wrapper. */
export const withParla =
  (Inner: Wrapper = (props) => props.children): Wrapper =>
  (props) => (
    <ParlaProvider parla={parla}>
      <Inner>{props.children}</Inner>
    </ParlaProvider>
  );
