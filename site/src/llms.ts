import { fileURLToPath } from 'node:url';

import { root } from 'astro:config/server';

import { pageSlugs, parsePage, toMarkdown } from './markdown.ts';
import type { Page } from './markdown.ts';
import { base, site } from './site.ts';

// Raw, as `scripts/agent-docs.ts` reads them: `astro:content` is untyped until `astro sync`.
const sources = import.meta.glob<string>('./content/docs/**/*.mdx', {
  query: '?raw',
  import: 'default',
  eager: true,
});

// Where a fence's `reference` starts: this module runs bundled, away from its file.
const repo = fileURLToPath(new URL('..', root));

export const markdownUrl = (slug: string, hash = ''): string => `${site}${base}/${slug}.md${hash}`;

/** The sidebar's pages, in its order, with their Markdown. */
export function markdownPages(): Array<Page & { readonly markdown: string }> {
  return pageSlugs().map((slug) => {
    const file = `./content/docs/${slug}.mdx`;
    if (!(file in sources)) {
      throw new Error(`No docs page "${slug}"`);
    }
    const page = parsePage(slug, sources[file]);
    return { ...page, markdown: toMarkdown(page, { href: markdownUrl, root: repo }) };
  });
}

export const markdownResponse = (text: string, type = 'text/markdown'): Response =>
  new Response(text, { headers: { 'Content-Type': `${type}; charset=utf-8` } });
