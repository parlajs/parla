---
'@parlajs/format-icu': patch
---

fix: ICU reads tags in each case's text alone, as FormatJS does: `a <{n, plural, one {b} other {c}}> d` prints `a <b> d`, where it failed the build
