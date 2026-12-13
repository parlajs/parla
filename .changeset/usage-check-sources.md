---
'@parlajs/compiler': patch
---

fix: `parla check --unused` reads names that start with a dot, skips `.git`, warns of an `include` that matches no file, and excludes a folder written with a trailing slash
