import { cleanup, render, renderHook, screen } from '@testing-library/react';
import type { RenderHookOptions, RenderOptions } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useParla } from '../src/index.ts';

import { checkout } from './testing/namespaces.ts';

// The testing page's `test/setup.ts`, here rather than in `setupFiles`.
vi.mock(import('@testing-library/react'), async (importOriginal) => {
  const rtl = await importOriginal();
  const { withParla } = await import('./testing/parla.tsx');
  return {
    ...rtl,
    // Casts: a function that wraps them cannot repeat their overloads.
    render: ((ui: ReactNode, options?: RenderOptions) =>
      rtl.render(ui, { ...options, wrapper: withParla(options?.wrapper) })) as typeof rtl.render,
    renderHook: ((hook: () => unknown, options?: RenderHookOptions<unknown>) =>
      rtl.renderHook(hook, {
        ...options,
        wrapper: withParla(options?.wrapper),
      })) as typeof rtl.renderHook,
  };
});

function Cart(): ReactNode {
  const { t } = useParla([checkout]);
  return <h1>{t.checkout.cart.items({ count: 2 })}</h1>;
}

describe('the testing page, with every render wrapped', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders a component and a hook with no wrapper', () => {
    render(<Cart />);
    expect(screen.getByRole('heading').textContent).toBe('2 items');
    const { result } = renderHook(() => useParla([checkout]));
    expect(result.current.t.checkout.cart.items({ count: 2 })).toBe('2 items');
  });
});
