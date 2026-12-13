import { defineConfig } from 'knip/config';

export default defineConfig({
  // knip has no CSS compiler (https://github.com/webpro-nl/knip/issues/945);
  // Starlight's `customCss` imports fonts this way
  compilers: {
    css: (text: string): string =>
      [...text.replaceAll(/\/\*[\s\S]*?\*\//g, '').matchAll(/@import\s+['"](?<id>[^'"]+)['"]/g)]
        .map(([, id]) => `import '${id}';`)
        .join('\n'),
  },
  vitest: {
    entry: ['tests/**/*.spec.{ts,tsx}'],
  },
  workspaces: {
    '.': {
      entry: ['scripts/*.ts', 'bench/*.bench.ts'],
    },
    'packages/*': {},
    site: {
      entry: [
        'parla.config.ts',
        'src/content/docs/**/*.mdx',
        // set by a Starlight plugin's hook, where knip does not look
        'src/components/{MarkdownContent,ThemeSelect}.astro',
      ],
    },
    'packages/compiler': {
      // imported by a specifier the scan computes, as an optional peer; Astro's compiler through `astro`
      ignoreDependencies: ['astro', 'svelte', 'vue', '@astrojs/compiler-rs'],
    },
    'packages/format-icu': {
      // the types of `@messageformat/parser` import `moo`; `skipLibCheck: false` needs them
      ignoreDependencies: ['@types/moo'],
    },
  },
});
