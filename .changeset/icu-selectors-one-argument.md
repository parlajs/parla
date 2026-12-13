---
'@parlajs/format-icu': patch
---

fix: selects or plurals of one argument with different keys, types or offsets keep each one's text, where a key only one had dropped the others', and add only the variants a value reaches, but for a plural whose locale decides which case another's key reads
