// The testing page's `test/parla.tsx`, with its namespace listed rather than globbed.
import { render as rtlRender, renderHook as rtlRenderHook } from '@testing-library/react';
import type {
  RenderHookOptions,
  RenderHookResult,
  RenderOptions,
  RenderResult,
} from '@testing-library/react';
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

/** Testing Library's, in `withParla`. */
export const render = (ui: ReactNode, options: RenderOptions = {}): RenderResult =>
  rtlRender(ui, { ...options, wrapper: withParla(options.wrapper) });

/** Testing Library's, in `withParla`. */
export const renderHook = <Result, Props>(
  hook: (props: Props) => Result,
  options: RenderHookOptions<Props> = {},
): RenderHookResult<Result, Props> =>
  rtlRenderHook(hook, { ...options, wrapper: withParla(options.wrapper) });
