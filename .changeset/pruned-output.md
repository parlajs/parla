---
'@parlajs/compiler': minor
'@parlajs/x18n-plugin': minor
---

feat!: only `parla build --prune` prunes `outDir`, needs `usage.allReaders` in a package with an entry point, and says where it keeps a namespace whole

Without Vite, a production build runs `parla build --prune`: `parla build` writes every message. A package with `exports`, `main` or `module` that prunes sets `usage.allReaders: true`: `"private": true` no longer allows it. A diagnostic's `level` may be `'info'`.
