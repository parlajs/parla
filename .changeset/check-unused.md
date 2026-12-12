---
'@parlajs/compiler': minor
'@parlajs/x18n-plugin': minor
---

feat!: only `parla check --unused` reports unused messages

`check` and `build` no longer warn `unused-key`: run `parla check --unused`, which needs `usage` in the config. `build()` takes `unused: true` in place of `usage: true`.
