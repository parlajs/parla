// oxlint-disable-next-line typescript/triple-slash-reference -- so the scripts and core's specs, which import this, see the package's types
/// <reference path="./remark-code-region.d.ts" />

import remarkCodeRegion, { PRESET_STRIP } from 'remark-code-region';
import type { Options } from 'remark-code-region';

/** The remark plugin, set to cut out a spec's `expect` lines. */
export const codeRegion = (rootDir: string): [typeof remarkCodeRegion, Options] => [
  remarkCodeRegion,
  { rootDir, strip: PRESET_STRIP.js },
];

/** A fence's code, from the `reference` in its meta, and its meta without it. */
export function referencedCode(
  meta: string,
  rootDir: string,
): { readonly meta: string | null; readonly value: string } {
  const node = { type: 'code', meta, value: '' };
  const [plugin, options] = codeRegion(rootDir);
  plugin(options)({ type: 'root', children: [node] });
  return node;
}
