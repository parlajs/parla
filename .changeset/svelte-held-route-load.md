---
'@parlajs/core': patch
'@parlajs/svelte': patch
---

fix: a route's `parla.load` while Svelte holds a switch back loads the locale on screen too, so its page no longer throws
