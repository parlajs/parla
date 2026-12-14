import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';

import { createParla, ParlaProvider } from '../src/index.ts';

import { catalog } from './app/src/parla/catalog.js';
import { checkout } from './app/src/parla/namespaces/checkout.js';
import Terms from './app/src/Terms.svelte';

// The example of site/src/content/docs/adapters/svelte/overview.mdx#rich-text
describe('rich text', () => {
  it("renders a tag's snippet around its children, in the locale switched to", async () => {
    const parla = createParla({ catalog });
    await parla.load([checkout]);
    render(Terms, {}, { wrapper: ParlaProvider, wrapperProps: { parla } });
    expect(screen.getByRole('paragraph').textContent).toBe('Accept the terms');
    expect(screen.getByRole('link').textContent).toBe('terms');
    expect(screen.getByRole('link').getAttribute('href')).toBe('/terms');
    await parla.switchLocale('it');
    expect(screen.getByRole('paragraph').textContent).toBe('Accetta i termini');
    expect(screen.getByRole('link').textContent).toBe('termini');
  });
});
