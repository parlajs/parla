import { describe, expect, it } from 'vitest';

import type { MessageInfo } from '../src/compile/info.ts';
import { namespaceTypes } from '../src/types/namespace.ts';

const info: MessageInfo = { params: new Map(), markup: new Set(), rich: false, plurals: [] };

describe(namespaceTypes, () => {
  it('writes a message as its key’s doc, where it closes no comment and starts no tag', () => {
    const { code } = namespaceTypes(
      new Map([
        ['old', { info, source: '@deprecated soon' }],
        ['mail', { info, source: 'Write to a@b.it, see {@link x} */ now' }],
        ['tag', { info, source: 'x @deprecated' }],
        ['zwsp', { info, source: 'x\u200B@deprecated' }],
        ['nel', { info, source: 'x\u0085@deprecated' }],
        ['cr', { info, source: 'x\r*@deprecated' }],
      ]),
      { name: 'AppMessages', defaults: new Set() },
    );
    expect(code).toContain(String.raw`/** \@deprecated soon */`);
    expect(code).toContain(String.raw`/** Write to a@b.it, see {\@link x} *\/ now */`);
    expect(code).toContain(String.raw`/** x \@deprecated */`);
    expect(code).toContain(`/** x\u200B${String.raw`\@`}deprecated */`);
    expect(code).toContain(`/** x\u0085${String.raw`\@`}deprecated */`);
    expect(code).toContain('/** x *@deprecated */');
  });
});
