import type { Namespace } from '@parlajs/core';
import { createElement, Suspense } from 'react';
import type { ReactNode } from 'react';

import { useParla } from './useParla.ts';

function Gate({
  namespaces,
  children,
}: {
  namespaces: ReadonlyArray<Namespace>;
  children?: ReactNode;
}): ReactNode {
  useParla(namespaces);
  return children;
}

/**
 * Loads the namespaces, all at once, showing `fallback` meanwhile: a `<Suspense>` for a part of a page
 * that no route loads. A locale switch never shows it again, as `switchLocale` loads first.
 */
export function ParlaLoad({
  namespaces,
  fallback,
  children,
}: {
  namespaces: ReadonlyArray<Namespace>;
  fallback?: ReactNode;
  children?: ReactNode;
}): ReactNode {
  return createElement(Suspense, { fallback }, createElement(Gate, { namespaces }, children));
}
