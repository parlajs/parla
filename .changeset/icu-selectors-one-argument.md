---
'@parlajs/format-icu': patch
---

fix: selects or plurals of one argument with different keys, types or offsets keep each one's text, where a key only one had dropped the others', and add only the variants a value reaches, unless a plural's locale decides which case another's key reads
