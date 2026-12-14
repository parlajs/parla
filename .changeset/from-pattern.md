---
'@parlajs/compiler': minor
'@parlajs/x18n-plugin': minor
---

feat!: a namespace imports its format, and `fromPattern` finds namespaces from a path pattern

Delete `formats` from `parla.config.ts` and pass the format itself, `format: icu`. A namespace's name
must be an identifier: list a file whose name is not one by hand, under another. A config that lists
catalogs from disk can use `fromPattern('locales/{locale}/{namespace}.json', icu)`, which a watcher
follows without importing the config again.
