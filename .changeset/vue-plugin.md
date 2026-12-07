---
'@parlajs/core': patch
'@parlajs/vue': minor
---

feat!: the Vue instance is a plugin, as Vue's guides have it

Replace `<ParlaProvider :parla>` with `app.use(parla)`; in tests, `mount(…, { global: { plugins: [parla] } })`.
