import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    benchmark: { include: ['bench/*.bench.ts'] },
    // a bench sharing the CPU with another times both
    fileParallelism: false,
    testTimeout: 120_000,
    // A shared runner's pauses failed a docs-only PR; a real slowdown fails twice.
    retry: 1,
    // Native Node: Vite's runner makes each export a getter, which every call between modules pays.
    experimental: { viteModuleRunner: false },
  },
  resolve: { conditions: ['@parlajs/source'] },
  ssr: { resolve: { conditions: ['@parlajs/source'] } },
});
