---
'@parlajs/format-icu': patch
---

fix: U+200E, U+200F and U+0085 between an ICU message's arguments, types and cases read as whitespace, as in FormatJS, where they failed the build
