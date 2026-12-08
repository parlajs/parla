// The testing page's `test/parla.tsx`, with its namespace listed rather than globbed.
import type { Component, Element } from 'solid-js';

import { createParla, ParlaProvider } from '../../src/index.ts';

import { catalog, checkout } from './namespaces.ts';

const parla = createParla({ catalog });
await parla.load([checkout]);

type Wrapper = Component<{ children: Element }>;

/** `<ParlaProvider>`, around a test's own wrapper. */
export const withParla =
  (Inner: Wrapper = (props) => props.children): Wrapper =>
  (props) => (
    <ParlaProvider parla={parla}>
      <Inner>{props.children}</Inner>
    </ParlaProvider>
  );
