---
'@parlajs/compiler': patch
'@parlajs/x18n-plugin': patch
---

fix: the usage scan follows a namespace loaded by a dropped `load`, or a `namespaces` prop or option, and reads no key from a hook's dependency array
