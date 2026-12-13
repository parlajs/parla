---
'@parlajs/compiler': patch
---

fix: the usage scan reads source files and folders behind symbolic links, whatever the glob, and skips a folder it cannot read
