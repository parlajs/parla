---
'@parlajs/core': minor
'@parlajs/react': minor
'@parlajs/solid': minor
'@parlajs/svelte': minor
'@parlajs/vue': minor
---

feat!: `matchLocale(catalog, requested)` takes a list or an `Accept-Language` header, and `parseAcceptLanguage` is internal

Pass the catalog first, and a header as it is: a missing one gives the source locale.

```diff
- matchLocale(navigator.languages, catalog.locales, catalog.sourceLocale);
+ matchLocale(catalog, navigator.languages);

- matchLocale(parseAcceptLanguage(request.headers.get('accept-language')), catalog.locales, catalog.sourceLocale);
+ matchLocale(catalog, request.headers.get('accept-language'));
```
