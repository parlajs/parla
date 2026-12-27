import { setImmediate } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

import { scanUsages } from '../src/usage/scan.ts';

const programs: Array<WeakRef<object>> = [];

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

describe('the memory a scan holds', () => {
  it('lets go of the program', async () => {
    const text = `import { a } from './parla/namespaces/a.js';
const { t } = useParla([a]);
t.a.title();`;
    await scanUsages({ path: 'a.tsx', text });
    // A `WeakRef` holds its target until the task that made it ends.
    await setImmediate();
    setFlagsFromString('--expose-gc');
    (runInNewContext('gc') as () => void)();
    expect(programs.map((program) => program.deref())).toStrictEqual([undefined]);
  });
});
