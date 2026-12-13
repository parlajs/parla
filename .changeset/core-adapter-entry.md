---
'@parlajs/core': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

feat!: `@parlajs/core/adapter` holds what the adapters share, and `@parlajs/core/app` what they re-export

An adapter imports `checkInstance` and `parlaMessage` from `@parlajs/core/adapter`, and loads through
its `loadShown`.
