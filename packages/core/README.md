# @parlajs/core

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/core
[npmVersionURL]: https://npmx.dev/package/@parlajs/core

[Parla](https://github.com/parlajs/parla)'s framework-agnostic runtime, all a plain JS app needs.
Apps usually add an adapter for the hooks: [`@parlajs/react`](../react), [`solid`](../solid),
[`svelte`](../svelte) or [`vue`](../vue).

```ts
import { createParla, matchLocale } from '@parlajs/core';

import { catalog } from './parla/catalog.js'; // written by `parla build`
import { checkout } from './parla/namespaces/checkout.js';

const parla = createParla({
  catalog,
  locale: matchLocale(catalog, navigator.languages),
});

const t = await parla.load([checkout]);
t.checkout.cart.items({ count: 3 }); // "3 items"

await parla.switchLocale('it'); // loads what is on screen, then switches
parla.loaded([checkout])?.checkout.cart.items({ count: 3 }); // "3 articoli": `t` stays in English
```

Docs: [`@parlajs/core`](https://parlajs.github.io/parla/core/api/),
[Server](https://parlajs.github.io/parla/core/server/). They also ship in `docs/`, for coding agents:
see [AI agents](https://parlajs.github.io/parla/agents/).

## License

[MIT](./LICENSE)
