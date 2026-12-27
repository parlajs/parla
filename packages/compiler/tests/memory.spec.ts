import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

import { scanUsages } from '../src/usage/scan.ts';

const programs = vi.hoisted((): Array<WeakRef<object>> => []);

vi.mock(import('oxc-parser'), async (original) => {
  const oxc = await original();
  return {
    ...oxc,
    parseSync: (...args): ReturnType<typeof oxc.parseSync> => {
      const parsed = oxc.parseSync(...args);
      programs.push(new WeakRef(parsed.program));
      return parsed;
    },
  };
});

async function collectGarbage(): Promise<void> {
  // A `WeakRef` holds its target until the task that made it ends.
  await new Promise((resolve) => {
    setImmediate(resolve);
  });
  setFlagsFromString('--expose-gc');
  (runInNewContext('gc') as () => void)();
}

describe('the memory a scan holds', () => {
  it('lets go of each program', async () => {
    const text = `import { a } from './parla/namespaces/a.js';
const { t } = useParla([a]);
t.a.title();`;
    for (const path of ['a.tsx', 'b.tsx', 'c.tsx']) {
      // oxlint-disable-next-line no-await-in-loop -- one at a time, as `parla check` scans
      await scanUsages({ path, text });
    }
    await collectGarbage();
    expect(programs).toHaveLength(3);
    expect(programs.filter((program) => program.deref())).toHaveLength(0);
  });
});
