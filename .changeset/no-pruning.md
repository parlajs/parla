---
'@parlajs/compiler': minor
'@parlajs/x18n-plugin': minor
---

feat!: only `parla check --unused` reports unused messages, and no build cuts them

Drop `usage.prune` and run `parla check --unused`, which needs `usage`: `check` and `build` no longer warn `unused-key`. `build()` takes `unused: true` in place of `usage: true`. A namespace read where the scan cannot follow is reported as `unfollowed-read`, whose `level` is `'info'`.
