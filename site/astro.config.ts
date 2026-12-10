import { fileURLToPath } from 'node:url';

import { unified } from '@astrojs/markdown-remark';
import react from '@astrojs/react';
import starlight from '@astrojs/starlight';
import type { StarlightPlugin } from '@astrojs/starlight/types';
import { parla } from '@parlajs/compiler/vite';
import { defineConfig } from 'astro/config';
import starlightBlog from 'starlight-blog';
import starlightLinksValidator from 'starlight-links-validator';

import { baseLinks } from './src/baseLinks.ts';
import { codeRegion } from './src/codeRegion.ts';
import { base, description, repo, sidebar, site } from './src/site.ts';

// After starlight-blog, which warns at an override set before it: these render its components.
const blogOverrides: StarlightPlugin = {
  name: 'parla-blog-overrides',
  hooks: {
    'config:setup': ({ config, updateConfig }) => {
      updateConfig({
        components: {
          ...config.components,
          MarkdownContent: './src/components/MarkdownContent.astro',
          ThemeSelect: './src/components/ThemeSelect.astro',
        },
      });
    },
  },
};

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
    '/why': `${base}/overview/`,
    '/migrating': `${base}/migrating/i18next/`,
  },
  markdown: {
    processor: unified({
      remarkPlugins: [codeRegion(fileURLToPath(new URL('..', import.meta.url)))],
      rehypePlugins: [[baseLinks, { base }]],
    }),
  },
  integrations: [
    react(),
    starlight({
      title: 'Parla',
      description,
      logo: { light: './public/logo.svg', dark: './public/logo-dark.svg', replacesTitle: true },
      favicon: '/icon.svg',
      social: [{ icon: 'github', label: 'GitHub', href: repo }],
      editLink: { baseUrl: `${repo}/edit/main/site/src/content/docs/` },
      // Code on the page's own background
      expressiveCode: {
        themes: ['github-dark-dimmed', 'github-light'],
        styleOverrides: {
          codeBackground: 'var(--sl-color-black)',
          borderColor: 'var(--sl-color-gray-5)',
          borderRadius: '0.75rem',
          frames: { shadowColor: 'transparent', editorTabBarBackground: 'var(--sl-color-gray-7)' },
        },
      },
      components: { PageTitle: './src/components/PageTitle.astro' },
      // Starlight's looks up a `404` entry, which Astro 7 warns about when it is missing.
      disable404Route: true,
      customCss: ['./src/styles/theme.css', './src/styles/site.css'],
      plugins: [
        starlightLinksValidator({ components: [['FeatureCard', 'href']] }),
        starlightBlog({
          authors: { marco: { name: 'Marco Pasqualetti', url: 'https://github.com/marcalexiei' } },
        }),
        blogOverrides,
      ],
      sidebar,
    }),
  ],
  vite: { plugins: [parla()] },
});
