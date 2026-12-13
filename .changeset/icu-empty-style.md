---
'@parlajs/format-icu': patch
---

fix: an ICU argument with an empty style, as in `{n, number, }`, fails the build, as in FormatJS
