// The testing page's `test/parla.tsx`, with its namespace listed rather than globbed.
import { createElement, Fragment } from 'react';
import type { JSXElementConstructor, ReactNode } from 'react';

import { createParla, ParlaProvider } from '../../src/index.ts';

import { catalog, checkout } from './namespaces.ts';

const parla = createParla({ catalog });
await parla.load([checkout]);

type Wrapper = JSXElementConstructor<{ children: ReactNode }>;

/** `<ParlaProvider>`, around a test's own wrapper. */
export const withParla = (Inner: Wrapper = Fragment): Wrapper =>
  function Wrapped({ children }) {
    return <ParlaProvider parla={parla}>{createElement(Inner, null, children)}</ParlaProvider>;
  };
