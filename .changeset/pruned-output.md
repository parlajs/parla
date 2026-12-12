---
'@parlajs/compiler': minor
'@parlajs/x18n-plugin': minor
---

feat!: only `parla build --prune` prunes `outDir`, needs `usage.allReaders` in a package with an entry point, and names a file where it keeps a namespace whole

Without Vite, a production build runs `parla build --prune`: `parla build` writes every message. A package with `exports`, `main` or `module` that prunes sets `usage.allReaders: true`: `"private": true` no longer allows it. `build()` returns the pruned chunks with `bundle: true`, and cuts `outDir`'s with `prune: true`. A diagnostic's `level` may be `'info'`.
