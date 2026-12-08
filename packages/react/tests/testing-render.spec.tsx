import { cleanup, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { useParla } from '../src/index.ts';

import { checkout } from './app/src/parla/namespaces/checkout.js';
import { render, renderHook } from './app/test/parla.tsx';

function Cart(): ReactNode {
  const { t } = useParla([checkout]);
  return <h1>{t.checkout.cart.items({ count: 2 })}</h1>;
}

describe("the testing page's render and renderHook", () => {
  afterEach(() => {
    cleanup();
  });

  it('render a component and a hook with no wrapper', () => {
    // region: render
    render(<Cart />);
    expect(screen.getByRole('heading').textContent).toBe('2 items');
    const { result } = renderHook(() => useParla([checkout]));
    // endregion: render
    expect(result.current.t.checkout.cart.items({ count: 2 })).toBe('2 items');
  });
});
