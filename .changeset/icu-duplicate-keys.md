---
'@parlajs/format-icu': patch
---

fix: an ICU selector with a key twice, as in `{g, select, a {A} a {B} other {C}}`, fails the build, where it printed both cases, as does an exact key FormatJS never matches, such as `=01`
