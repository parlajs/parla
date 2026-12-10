// Imports no Starlight: Node reads this file too, and its types fail lib check outside the site.
export const site = 'https://parlajs.github.io';
export const base = '/parla';
export const description =
  'Type-safe i18n: one API, per-locale lazy loading, ICU and MessageFormat 2.';
export const repo = 'https://github.com/parlajs/parla';
export const showcase = 'https://parlajs.github.io/parla-showcase/';

// `slug` fails the build for a page that does not exist
export const sidebar = [
  {
    label: 'Introduction',
    items: [
      { label: 'Overview', slug: 'overview' },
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
      { label: '@parlajs/x18n-plugin', slug: 'tooling/x18n' },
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
      {
        label: 'Benchmarks',
        link: 'https://github.com/parlajs/parla-benchmark',
      },
    ],
  },
];
