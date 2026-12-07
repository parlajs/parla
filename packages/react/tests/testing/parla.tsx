// The testing page's `test/parla.tsx`, with its namespace listed rather than globbed.
import { Fragment } from 'react';
import type { JSXElementConstructor, ReactNode } from 'react';

import { createParla, ParlaProvider } from '../../src/index.ts';

import { catalog, checkout } from './namespaces.ts';

const parla = createParla({ catalog });
await parla.load([checkout]);

type Wrapper = JSXElementConstructor<{ children: ReactNode }>;

/** `<ParlaProvider>`, around a test's own wrapper. */
export const withParla = (Inner: Wrapper = Fragment): Wrapper =>
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- it captures `Inner`, in JSX
  function Wrapped({ children }) {
    return (
      <ParlaProvider parla={parla}>
        <Inner>{children}</Inner>
      </ParlaProvider>
    );
  };
