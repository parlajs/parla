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
      ]),
      { name: 'AppMessages', defaults: new Set() },
    );
    expect(code).toContain(String.raw`/** \@deprecated soon */`);
    expect(code).toContain(String.raw`/** Write to a@b.it, see {\@link x} *\/ now */`);
    expect(code).toContain(String.raw`/** x \@deprecated */`);
  });
});
