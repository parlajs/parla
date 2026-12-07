import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineProject } from 'vitest/config';

export default defineProject({
  plugins: [
    svelte({ configFile: false, compilerOptions: { experimental: { async: true } } }),
    svelteTesting(),
  ],
  test: {
    environment: 'happy-dom',
    setupFiles: ['../../scripts/vitest-console.ts'],
    include: ['./tests/*.spec.ts'],
  },
  // Keep the condition in sync with `tsconfig.base.json#customConditions`.
  resolve: {
    conditions: ['@parlajs/source', 'browser', 'development'],
  },
  ssr: {
    resolve: {
      conditions: ['@parlajs/source', 'browser', 'development'],
    },
  },
});
