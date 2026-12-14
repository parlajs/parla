---
'@parlajs/core': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

refactor!: what only adapters use moves to `@parlajs/core/adapter`

`createParla` takes no `wrapRich` or `wrapTag`, and `load` and `loaded` take no locale. An adapter calls `createParlaWith(options, { wrapRich, wrapTag })`, `loadShown` and `loadedShown`.
