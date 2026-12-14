---
'@parlajs/core': minor
'@parlajs/compiler': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
'@parlajs/x18n-plugin': minor
---

feat!: generated types import and augment `@parlajs/core`, and adapters re-export nothing of it

List `@parlajs/core` in the app's dependencies, import its names from it, and delete `runtime` from `parla.config.ts`.

```diff
  // parla.config.ts
  export default defineConfig({
-   runtime: '@parlajs/react',
    …
  });
```

```diff
- import { matchLocale, textDirection, type Locale } from '@parlajs/react';
+ import { matchLocale, textDirection, type Locale } from '@parlajs/core';
  import { useParla } from '@parlajs/react';
```
