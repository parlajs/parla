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

Import `matchLocale`, `Locale`, `textDirection` and core's other names from `@parlajs/core`, which an
app lists in its own dependencies, and delete `runtime` from `parla.config.ts`.
