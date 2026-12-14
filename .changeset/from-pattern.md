---
'@parlajs/compiler': minor
'@parlajs/x18n-plugin': minor
---

feat!: a namespace imports its format, and `fromPattern` finds namespaces from a path pattern

Delete `formats` and pass the format itself. A namespace's name must be an identifier: list a file whose name is not one by hand, under another. `fromPattern` replaces listing catalogs from disk, and a watcher follows it without importing the config again.

```diff
  import { icu } from '@parlajs/format-icu';

  export default defineConfig({
-   formats: { icu },
    namespaces: {
-     checkout: { format: 'icu', path: 'locales/{locale}/checkout.json' },
-     'scope-audit': { format: 'icu', path: 'locales/{locale}/scope-audit.json' },
+     checkout: { format: icu, path: 'locales/{locale}/checkout.json' },
+     scopeAudit: { format: icu, path: 'locales/{locale}/scope-audit.json' },
    },
  });
```

```diff
- import { readdirSync } from 'node:fs';
- import { defineConfig } from '@parlajs/compiler';
+ import { defineConfig, fromPattern } from '@parlajs/compiler';

  export default defineConfig({
-   formats: { icu },
-   namespaces: Object.fromEntries(
-     readdirSync('locales/en').map((f) => [f.slice(0, -5), { format: 'icu', path: `locales/{locale}/${f}` }]),
-   ),
+   namespaces: fromPattern('locales/{locale}/{namespace}.json', icu),
  });
```
