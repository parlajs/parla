// @vitest-environment node
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { Catalog } from '@parlajs/core';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import { describe, expect, it, onTestFinished } from 'vitest';

import { createParla } from '../src/index.ts';

import Bare from './Bare.svelte';
import { broken } from './shop.ts';

const catalog: Catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

describe('@parlajs/svelte on a server', () => {
  it('renders ParlaLoad pending, and handles its failed download', async () => {
    const unhandled: Array<unknown> = [];
    const onRejection = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onRejection);
    onTestFinished(() => {
      process.off('unhandledRejection', onRejection);
    });
    const parla = createParla({ catalog: { ...catalog } });
    const { body } = render(Bare, { props: { parla, load: [broken] } });
    expect(body).toContain('<u>pending</u>');
    // Past the download's failure, without handling it here.
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(unhandled).toStrictEqual([]);
  });

  const src = path.join(import.meta.dirname, '../src');

  it.each(globSync('*.svelte', { cwd: src }))(
    'renders no whitespace of %s in an app that preserves it',
    (file) => {
      const source = readFileSync(path.join(src, file), 'utf8');
      const compiled = (preserveWhitespace: boolean): string =>
        compile(source, { filename: file, generate: 'server', preserveWhitespace }).js.code;
      expect(compiled(true)).toBe(compiled(false));
    },
  );
});
