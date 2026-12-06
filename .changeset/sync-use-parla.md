---
'@parlajs/svelte': minor
'@parlajs/vue': minor
'@parlajs/compiler': minor
---

feat!: `useParla` is synchronous in Vue and Svelte

Load first, in a route's loader or a `<ParlaLoad>`; otherwise `useParla` throws, naming what to load.
Remove the `await` before `useParla`: Vue still compiles one, and keeps `setup` async. Neither
`<Suspense>` in Vue nor `experimental.async` in Svelte is needed any longer.
