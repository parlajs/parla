// Imports no Starlight: Node reads this file too, and its types fail lib check outside the site.
import { siteLinks } from '@parlajs/site-kit/sites.js';

export const site = 'https://parlajs.github.io';
export const base = '/parla';
export const description =
  'Type-safe i18n: one API, per-locale lazy loading, ICU and MessageFormat 2.';
export const repo = 'https://github.com/parlajs/parla';
// Node reads this file too, where `import.meta` has no `env`.
export const dev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;
const sites = siteLinks({ dev });
export const { blog, showcase } = sites;

// In dev each app has its own server, as the showcase's `adapters.ts` sets; built, a folder of the index.
const showcasePorts = { react: 5174, solid: 5175, svelte: 5176, vue: 5177 };

export type ShowcaseApp = keyof typeof showcasePorts;

export const showcaseApp = (framework: ShowcaseApp): string =>
  dev ? `http://localhost:${showcasePorts[framework]}/` : `${showcase}${framework}/`;

// `slug` fails the build for a page that does not exist
export const sidebar = [
  {
    label: 'Introduction',
    items: [
      { label: 'What is Parla?', slug: 'introduction' },
      {
        label: 'Getting started',
        slug: 'getting-started',
      },
      { label: 'AI agents', slug: 'agents' },
    ],
  },
  {
    label: 'Core',
    items: [
      { label: 'Namespaces', slug: 'core/namespaces' },
      { label: 'Loading', slug: 'core/loading' },
      {
        label: 'Switching locale',
        slug: 'core/switching-locale',
      },
      {
        label: 'Plurals and selects',
        slug: 'core/plurals-and-selects',
      },
      { label: 'Formatting', slug: 'core/formatting' },
      { label: 'Rich text', slug: 'core/rich-text' },
      { label: 'Fallbacks', slug: 'core/fallbacks' },
      { label: 'Monorepos', slug: 'core/monorepos' },
      {
        label: 'Runtimes and React Native',
        slug: 'core/runtimes',
      },
      { label: 'Server', slug: 'core/server' },
    ],
  },
  {
    label: 'Format adapters',
    items: [
      { label: 'ICU', slug: 'formats/icu' },
      { label: 'MessageFormat 2', slug: 'formats/mf2' },
      {
        label: 'Writing a format adapter',
        slug: 'formats/writing-an-adapter',
      },
    ],
  },
  {
    label: 'Framework adapters',
    items: [
      {
        label: 'React',
        collapsed: true,
        items: [
          { label: 'Overview', slug: 'adapters/react/overview' },
          { label: 'Testing', slug: 'adapters/react/testing' },
          { label: 'Next.js', slug: 'adapters/react/nextjs' },
        ],
      },
      {
        label: 'Solid',
        collapsed: true,
        items: [
          { label: 'Overview', slug: 'adapters/solid/overview' },
          { label: 'Testing', slug: 'adapters/solid/testing' },
        ],
      },
      {
        label: 'Svelte',
        collapsed: true,
        items: [
          { label: 'Overview', slug: 'adapters/svelte/overview' },
          { label: 'Testing', slug: 'adapters/svelte/testing' },
        ],
      },
      {
        label: 'Vue',
        collapsed: true,
        items: [
          { label: 'Overview', slug: 'adapters/vue/overview' },
          { label: 'Testing', slug: 'adapters/vue/testing' },
        ],
      },
      {
        label: 'Writing an adapter',
        slug: 'adapters/writing-an-adapter',
      },
    ],
  },
  {
    label: 'Tooling',
    items: [
      { label: 'x18n-plugin-parla', slug: 'tooling/x18n' },
      { label: 'knip', slug: 'tooling/knip' },
    ],
  },
  {
    label: 'Reference',
    items: [
      { label: '@parlajs/core', slug: 'core/api' },
      { label: 'CLI and Vite plugin', slug: 'core/cli' },
      { label: 'parla.config.ts', slug: 'core/config' },
    ],
  },
  {
    label: 'Other libraries',
    items: [
      { label: 'Comparison', slug: 'comparison' },
      {
        label: 'Migrating',
        collapsed: true,
        items: [
          { label: 'From i18next', slug: 'migrating/i18next' },
          { label: 'From react-intl', slug: 'migrating/react-intl' },
        ],
      },
    ],
  },
  {
    label: 'Links',
    items: [
      { label: 'GitHub', link: repo },
      { label: 'Showcase', link: showcase },
      { label: 'Blog', link: blog },
      { label: 'Parla for Blood', link: sites.blood },
      {
        label: 'Benchmarks',
        link: 'https://github.com/parlajs/parla-benchmark',
      },
    ],
  },
];
