---
'@parlajs/format-icu': patch
---

fix: a `#` in a number style directly in a plural's case, as in `{n, number, ::.0#}`, no longer fails the build
