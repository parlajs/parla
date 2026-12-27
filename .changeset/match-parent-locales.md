---
'@parlajs/core': patch
---

fix: `matchLocale` finds a region's closest relative

`es-MX` finds `es-419` before `es`, `pt-AO` finds `pt-PT` before `pt`, `en-CA` finds `en` before `en-GB`, and `nb` finds `no`, in any order of `locales`.
