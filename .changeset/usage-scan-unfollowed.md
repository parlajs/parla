---
'@parlajs/compiler': patch
'@parlajs/x18n-plugin': patch
---

fix: the usage scan keeps whole a namespace passed on through `arguments`, imported by `import x = require(…)`, loaded by `createRequire`, or named with another extension or a query, and reads a file nested too deeply to scan as one it cannot parse
