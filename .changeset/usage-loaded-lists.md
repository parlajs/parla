---
'@parlajs/compiler': patch
'@parlajs/x18n-plugin': patch
---

fix: the usage scan follows a namespace loaded by a dropped `load`, a `namespaces` prop or option, or a list built elsewhere, reads no key from a React hook's dependency array, and skips a `.load` on an installed package that depends on no Parla package, `yaml.load(text)`
