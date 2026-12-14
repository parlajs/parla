---
'@parlajs/core': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

refactor!: what only adapters use moves to `@parlajs/core/adapter`

`load` and `loaded` read the current locale: an app loads another one by switching to it. An adapter builds its instance with `createParlaWith`, and reads the locale on screen with `loadShown` and `loadedShown`.

```diff
- const t = await parla.load([checkout], 'it');
+ await parla.switchLocale('it');
+ const t = await parla.load([checkout]);
```

```diff
- import { createParla, type WrapRich } from '@parlajs/core';
- const parla = createParla({ ...options, wrapRich, wrapTag });
+ import { createParlaWith, type WrapRich } from '@parlajs/core/adapter';
+ const parla = createParlaWith(options, { wrapRich, wrapTag });
```
