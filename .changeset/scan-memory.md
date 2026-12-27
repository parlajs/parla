---
'@parlajs/compiler': patch
---

fix: the usage scan frees each file once read

`parla check --unused` and x18n kept every scanned file's syntax tree in memory, about 350 MB for 1,500 files.
