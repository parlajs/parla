---
'@parlajs/core': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

feat!: `switchLocale` resolves `false` once a later switch took its place

Persist a locale only when `await switchLocale(locale)` is `true`.
