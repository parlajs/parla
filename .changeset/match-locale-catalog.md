---
'@parlajs/core': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

feat!: `matchLocale(catalog, requested)` takes a list or an `Accept-Language` header, and `parseAcceptLanguage` is internal

Write `matchLocale(catalog, navigator.languages)` for `matchLocale(navigator.languages, catalog.locales, catalog.sourceLocale)`,
and pass a header to it as it is.
