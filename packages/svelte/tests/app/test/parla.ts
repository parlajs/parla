import { createParla } from '@parlajs/svelte';
import type { Namespace } from '@parlajs/svelte';

import { catalog } from '../src/parla/catalog.js';

const modules = import.meta.glob<Record<string, Namespace>>('../src/parla/namespaces/*.js', {
  eager: true,
});

export const parla = createParla({ catalog });
await parla.load(Object.values(modules).flatMap((mod) => Object.values(mod)));
