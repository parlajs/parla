---
'@parlajs/compiler': patch
'x18n-plugin-parla': patch
---

fix: an `import()` through an alias reaches only the namespace its file names

`import('@/pages/About')` hid every unused message; a path built at run time, ``import(`@/${page}`)``, still reaches any namespace.
