import { fileURLToPath } from 'node:url';

import { unified } from '@astrojs/markdown-remark';
import react from '@astrojs/react';
import starlight from '@astrojs/starlight';
import { parla } from '@parlajs/compiler/vite';
import { expressiveCode } from '@parlajs/site-kit/expressiveCode.ts';
import { baseLinks, localLinks } from '@parlajs/site-kit/links.ts';
import { defineConfig } from 'astro/config';
import starlightLinksValidator from 'starlight-links-validator';

import { codeRegion } from './src/codeRegion.ts';
import { base, blog, description, dev, repo, sidebar, site } from './src/site.ts';

export default defineConfig({
  site,
  base,
  // Old pages' links: each framework's pages sit in its own folder.
  redirects: {
    ...Object.fromEntries(
      ['react', 'solid', 'svelte', 'vue'].map((name) => [
        `/adapters/${name}`,
        `${base}/adapters/${name}/overview/`,
      ]),
    ),
    '/adapters/react-testing': `${base}/adapters/react/testing/`,
    '/adapters/nextjs': `${base}/adapters/react/nextjs/`,
    '/migrating': `${base}/migrating/i18next/`,
    // The docs' first page, which posts elsewhere link
    '/land': `${base}/introduction/`,
    // The blog has its own site.
    '/blog': `${blog}posts/`,
    '/blog/2026-12-03-introducing-parla': `${blog}posts/2026-12-03-introducing-parla/`,
  },
  markdown: {
    processor: unified({
      remarkPlugins: [codeRegion(fileURLToPath(new URL('..', import.meta.url)))],
      rehypePlugins: [
        [baseLinks, { base }],
        [localLinks, { dev }],
      ],
    }),
  },
  integrations: [
    react(),
    starlight({
      title: 'Parla',
      description,
      logo: { light: './public/logo.svg', dark: './public/logo-dark.svg', replacesTitle: true },
      favicon: '/icon.svg',
      head: [
        { tag: 'meta', attrs: { property: 'og:image', content: `${site}${base}/socialImage.png` } },
        {
          tag: 'meta',
          attrs: { property: 'og:image:alt', content: 'Parla: type-safe i18n for TypeScript' },
        },
      ],
      social: [{ icon: 'github', label: 'GitHub', href: repo }],
      editLink: { baseUrl: `${repo}/edit/main/site/src/content/docs/` },
      expressiveCode,
      components: {
        MarkdownContent: './src/components/MarkdownContent.astro',
        PageTitle: './src/components/PageTitle.astro',
        ThemeSelect: './src/components/ThemeSelect.astro',
      },
      customCss: [
        '@parlajs/site-kit/starlight.css',
        './src/styles/theme.css',
        './src/styles/site.css',
      ],
      plugins: [starlightLinksValidator({ components: [['FeatureCard', 'href']] })],
      sidebar,
    }),
  ],
  vite: { plugins: [parla()] },
});
