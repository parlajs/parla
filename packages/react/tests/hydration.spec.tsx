import { PassThrough } from 'node:stream';
import { text } from 'node:stream/consumers';

import type { ReactNode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToPipeableStream } from 'react-dom/server';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { createParla, ParlaLoad, ParlaProvider, useParla } from '../src/index.ts';
import type { Parla } from '../src/index.ts';

import { catalog } from './app/src/parla/catalog.js';
import { checkout } from './app/src/parla/namespaces/checkout.js';

const browser = { createParla, ParlaLoad, ParlaProvider, useParla };
type Adapter = typeof browser;

// Instances of one catalog share what they downloaded: this one downloads, as a new page does.
const fresh = (adapter: Adapter): Parla => adapter.createParla({ catalog: { ...catalog } });

function page(adapter: Adapter, parla: Parla): ReactNode {
  function Cart(): ReactNode {
    const { t } = adapter.useParla([checkout]);
    return <h1>{t.checkout.cart.items({ count: 2 })}</h1>;
  }
  return (
    <adapter.ParlaProvider parla={parla}>
      <adapter.ParlaLoad namespaces={[checkout]} fallback="loading">
        <Cart />
      </adapter.ParlaLoad>
    </adapter.ParlaProvider>
  );
}

describe('a server-rendered page', () => {
  it('keeps the HTML of a ParlaLoad in place while it hydrates', async () => {
    // A copy of its own, as a server has: React allows one renderer per context.
    vi.resetModules();
    const server = await import('../src/index.ts');
    const html = new PassThrough();
    const { pipe } = renderToPipeableStream(page(server, fresh(server)), {
      onAllReady: () => {
        pipe(html);
      },
    });
    const container = document.createElement('div');
    container.innerHTML = await text(html);
    const heading = container.querySelector('h1');
    expect(heading?.textContent).toBe('2 items');

    const global = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    global.IS_REACT_ACT_ENVIRONMENT = false;
    const seen: Array<string> = [];
    const observer = new MutationObserver(() => {
      seen.push(container.textContent);
    });
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    const onRecoverableError = vi.fn<(error: unknown) => void>();
    const parla = fresh(browser);
    const root = hydrateRoot(container, page(browser, parla), { onRecoverableError });
    onTestFinished(() => {
      observer.disconnect();
      root.unmount();
      global.IS_REACT_ACT_ENVIRONMENT = true;
    });
    await vi.waitFor(() => {
      expect(parla.loaded([checkout])).toBeDefined();
    });
    await parla.switchLocale('it');
    await vi.waitFor(() => {
      expect(container.textContent).toBe('2 articoli');
    });
    expect(container.querySelector('h1')).toBe(heading);
    expect(seen).toStrictEqual(['2 articoli']);
    expect(onRecoverableError).not.toHaveBeenCalled();
  });
});
