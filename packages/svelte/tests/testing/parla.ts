// The testing page's `test/parla.ts`, with its namespace listed rather than globbed.
import { createParla } from '../../src/index.ts';

import { catalog, checkout } from './namespaces.ts';

export const parla = createParla({ catalog });
await parla.load([checkout]);
